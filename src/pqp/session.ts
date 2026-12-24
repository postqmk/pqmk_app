import { Mutex, PACKET_SIZE, TimeoutError, type Transport } from '@/hid/transport'
import { VM_ERRORS, type SuperLumiInfo } from '@/superlumi/protocol'
import { blobFormats, commands } from './firmware/bindings'
import { Client, type Command } from './firmware/client'
import { physicalLayout, type Description } from './description'
import { supported, encodeValue, decodeValue, type Setting } from './settings'

export type Progress = { action: string; ready: boolean } | null
export type SettingAction = 'get' | 'set' | 'save' | 'revert'
export interface Power {
  host: number
  profile: number
  battery: number | null
  level: number
  charge: number
  wake: number
}

export function sameBytes(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

// The HID mutex protects individual reports. A single operation here can span
// many reports, including the entire lifetime of the shared staging buffer.
export class Session {
  private queue = new Mutex()
  private cooldown = 0
  readonly layout
  private constructor(
    private client: Client,
    readonly doc: Description,
    private progress: (p: Progress) => void,
  ) {
    this.layout = physicalLayout(doc)
  }

  static async connect(
    transport: Transport,
    progress: (p: Progress) => void,
    active: () => boolean,
  ) {
    let probing = true
    const client = new Client(async (packet, accept) => {
      if (!active()) throw Error('Disconnected')
      const reply = await transport.exchange(
        packet,
        (r) => accept(r) || (probing && r[0] === 0xff && r[2] === packet[2] && r[3] === packet[3]),
      )
      if (!active()) throw Error('Disconnected')
      if (reply[0] === 0xff) throw new TimeoutError()
      probing = false
      return reply
    }, transport.reportSize ?? PACKET_SIZE)
    try {
      await client.discover()
    } catch (e) {
      if (probing && e instanceof TimeoutError) return null
      throw e
    }
    const doc = (await client.describe()) as Description
    return new Session(client, doc, progress)
  }

  sub(id: number) {
    return this.doc.subsystems.find((s) => s.id === id && s.version[0] === 1)
  }
  has(cmd: Command, consent = 'open') {
    const [sub, id] = commands[cmd]
    return !!this.sub(sub)?.commands?.some(
      (c) => c.id === id && c.name === cmd && c.consent === consent,
    )
  }
  blob(sub: number, id: number) {
    const key = `${sub}:${id}`
    const format = blobFormats[key as keyof typeof blobFormats]
    if (!format) return
    return this.sub(sub)?.blobs?.find((b) => b.id === id && b.format === format && b.read)
  }
  writable(sub: number, id: number) {
    const b = this.blob(sub, id)
    return b?.write === true && b.consent === 'confirmed'
  }
  private async bytes(sub: number, id: number) {
    if (!this.blob(sub, id)) throw Error('Unavailable PQP data')
    const data = await this.client.blob(sub, id)
    if (data.encoding !== 0 || data.bytes.length !== data.decoded) throw Error('Invalid PQP data')
    return data.bytes
  }
  readMap(id = 0) {
    return this.queue.run(() => this.bytes(2, id))
  }

  private async consent(
    action: string,
    run: (ask: () => void) => Promise<void>,
    hostChange = false,
  ) {
    this.progress({ action, ready: false })
    try {
      const delay = this.cooldown - Date.now()
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
      await run(() => this.progress({ action, ready: true }))
      const { cooldownMs } = this.client
      this.cooldown = cooldownMs ? Date.now() + cooldownMs + 50 : 0
    } catch (error) {
      if (!hostChange && error instanceof Error && error.message === 'LOCKED')
        throw Error('The keyboard refused confirmation. Check that key lighting is on.')
      if (error instanceof Error && error.message === 'CANCELLED')
        throw Error('Cancelled on the keyboard')
      throw error
    } finally {
      this.progress(null)
    }
  }

  writeMap(id: number, bytes: Uint8Array, original?: Uint8Array) {
    return this.queue.run(async () => {
      if (!this.writable(2, id)) throw Error('This keyboard does not support that change')
      if (original && !sameBytes(original, await this.bytes(2, id)))
        throw Error('The keyboard changed. Reload before applying your edits.')
      await this.consent(
        ['Apply keymap', 'Write macros', 'Restore keymap and macros'][id]!,
        (ask) => this.client.upload(2, id, bytes, ask),
      )
      if (!sameBytes(bytes, await this.bytes(2, id)))
        throw Error('The keyboard returned different data after writing')
    })
  }
  private confirm(cmd: Command, action: string, prefix = new Uint8Array()) {
    if (!this.has(cmd, 'confirmed')) throw Error('Unsupported PQP command')
    return this.consent(
      action,
      (ask) => this.client.confirm(cmd, ask, prefix),
      cmd === 'select_host',
    )
  }
  resetMap() {
    return this.queue.run(() => this.confirm('reset_map', 'Reset keymap'))
  }

  setting(sub: number, s: Setting, action: SettingAction, values: number[] = []) {
    if (
      !supported(s) ||
      (action !== 'get' && (s.access === 'read' || (action !== 'set' && s.access !== 'persistent')))
    )
      throw Error('Unsupported setting')
    const key = Uint8Array.of(sub, s.id, s.id >> 8)
    const prefix =
      action === 'set' || action === 'save' ? Uint8Array.of(...key, ...encodeValue(s, values)) : key
    return this.queue.run(async () => {
      if (action !== 'get' && s.consent === 'confirmed') {
        await this.consent(
          { set: 'Apply', revert: 'Revert', save: 'Save' }[action] + ' ' + s.label,
          (ask) => this.client.confirm(action, ask, prefix),
        )
        return decodeValue(s, await this.client.read('get', key))
      }
      return decodeValue(s, await this.client.read(action, prefix))
    })
  }

  power(): Promise<Power> {
    return this.queue.run(async () => {
      if (!this.has('power')) throw Error('Power information unavailable')
      const data = await this.client.read('power')
      if (data.length !== 6) throw Error('Invalid power reply')
      return {
        host: data[0]!,
        profile: data[1]!,
        battery: data[2]! <= 100 ? data[2]! : null,
        level: data[3]!,
        charge: data[4]!,
        wake: data[5]!,
      }
    })
  }
  selectHost(host: number, profile: number, pair: boolean) {
    if (
      ![2, 3, 4].includes(host) ||
      !Number.isInteger(profile) ||
      profile < 0 ||
      profile > (host === 3 ? 2 : 0) ||
      (pair && host === 2)
    )
      throw Error('Invalid host selection')
    const target = host === 3 ? 'Bluetooth ' + (profile + 1) : host === 4 ? '2.4 GHz' : 'USB'
    return this.queue.run(() =>
      this.confirm(
        'select_host',
        (pair ? 'Pair ' : 'Switch to ') + target,
        Uint8Array.of(host, profile, +pair),
      ),
    )
  }

  info(): Promise<SuperLumiInfo> {
    return this.queue.run(async () => {
      const data = await this.client.read('script_info')
      if (data.length !== 13) throw Error('Invalid script details')
      const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
      return {
        protocol: this.sub(4)!.version[0],
        maxImage: v.getUint16(0, true),
        arena: v.getUint16(2, true),
        leds: data[4]!,
        rows: data[5]!,
        cols: data[6]!,
        loaded: !!data[7],
        runtimeError: VM_ERRORS[data[8]!] ?? String(data[8]),
        storage: !!data[9] && this.has('script_save', 'confirmed'),
        active: !!data[10],
        bytecode: data[11]!,
        confirm: data[12]!,
      }
    })
  }
  upload(image: Uint8Array) {
    return this.queue.run(() =>
      this.consent('Run script', (ask) => this.client.upload(4, 0, image, ask)),
    )
  }
  save(image?: Uint8Array) {
    return this.queue.run(async () => {
      if (!image || !this.has('script_save', 'confirmed')) throw Error('Cannot save script')
      await this.consent('Keep script after restart', async (ask) => {
        if (!sameBytes(image, await this.bytes(4, 0)))
          throw Error('Running script changed before save')
        await this.client.confirm('script_save', ask)
      })
    })
  }
  erase() {
    return this.queue.run(async () => {
      await this.confirm('script_erase', 'Stop and erase script')
      return true
    })
  }
}
