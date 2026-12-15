/**
 * SuperLumi's raw HID protocol (quantum/superlumi/superlumi.c), ported from the firmware's
 * lib/python/qmk/superlumi/protocol.py. Packets start with 0xF5, which VIA doesn't use.
 */
import { padPacket, type Transport } from '@/hid/transport'

export const RAW_HID_ID = 0xf5
export const PROTOCOL_VERSION = 7
/** The bytecode version and image layout this app expects (lib/python/qmk/superlumi/bytecode.py). */
export const BYTECODE_VERSION = 3
export const BYTECODE_MAGIC = [0x53, 0x4c] // "SL"
export const BYTECODE_HEADER_SIZE = 14

const VIA_UNHANDLED = 0xff

export const enum Cmd {
  Info = 0,
  Begin = 1,
  Data = 2,
  Commit = 3,
  Save = 4,
  Erase = 5,
  Confirm = 6,
  Read = 7,
}

/** How the keyboard confirms uploads (INFO byte 16). */
export const enum ConfirmMode {
  None = 0,
  Key = 1,
  Locked = 2,
  Keys = 3,
}

export const STATUS_NO_SCRIPT = 0x83
export const STATUS_NO_STORAGE = 0x84
export const STATUS_PENDING = 0x87
export const STATUS_BUSY = 0x8a
export const STATUS_COOLDOWN = 0x8b

/** Why the VM rejects a script (bytecode.ERRORS). */
export const VM_ERRORS = [
  'ok',
  'size',
  'magic',
  'crc',
  'limits',
  'handler',
  'opcode',
  'operand',
  'jump',
  'stack',
  'falloff',
  'budget',
] as const

const REJECTIONS: Record<string, string> = {
  magic: 'not a script for this firmware (made for another bytecode version?)',
  limits: "too many variables, or its arrays don't fit the keyboard's memory",
}

const STATUS: Record<number, string> = {
  0x80: 'unknown command',
  0x81: 'bad length',
  0x82: 'bad offset',
  0x83: 'no script',
  0x84: 'this keyboard cannot save scripts',
  0x85: 'storage error',
  0x86: 'the lighting is off; turn it on first',
  0x87: 'waiting for the confirm key',
  0x88: 'cancelled on the keyboard (another key was pressed, the time ran out, the lighting went off, or the keyboard slept or changed connection)',
  0x89: 'this keyboard takes no uploads: it has no confirm key, or one of its confirm keys has no LED',
  0x8a: 'another upload is waiting for confirmation on the keyboard: do not press the blinking key for it (it gives up after 30 seconds)',
  0x8b: 'the keyboard is still finishing the last upload (after a cancel that was not a key press, for up to 30 seconds), or has just started',
}
VM_ERRORS.forEach((name, index) => {
  if (index) STATUS[index] = `script rejected: ${REJECTIONS[name] ?? name}`
})

export function statusMessage(status: number): string {
  return STATUS[status] ?? `error ${status}`
}

/**
 * Request bytes after the status that replies keep, so a reply to another program's request (every program reading
 * the keyboard sees all replies) can be told apart: the length, the offset and count, and the tag.
 */
const ECHOED: Partial<Record<Cmd, number>> = {
  [Cmd.Begin]: 2,
  [Cmd.Data]: 3,
  [Cmd.Commit]: 4,
  [Cmd.Confirm]: 4,
  [Cmd.Read]: 3,
}

export const CHUNK = 32 - 6
const CONFIRM_POLL_MS = 100
const COMMIT_RETRY_MS = 10_000

export const DO_NOT_PRESS =
  'another program changed the upload on its way to the keyboard: do not press the blinking key (it gives up after 30 seconds)'
const DO_NOT_PRESS_BLINKING =
  'if keys blink on the keyboard, do not press them (they give up after 30 seconds)'

export class SuperLumiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly reply?: Uint8Array,
  ) {
    super(message)
    this.name = 'SuperLumiError'
  }
}

export class NotSuperLumiError extends SuperLumiError {
  constructor(message = 'the keyboard does not support SuperLumi') {
    super(message)
    this.name = 'NotSuperLumiError'
  }
}

export interface SuperLumiInfo {
  protocol: number
  maxImage: number
  arena: number
  leds: number
  rows: number
  cols: number
  loaded: boolean
  runtimeError: string
  storage: boolean
  active: boolean
  bytecode: number
  confirm: ConfirmMode
}

const le16 = (r: Uint8Array, at: number) => (r[at] ?? 0) | ((r[at + 1] ?? 0) << 8)
const le32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, n >>> 24]
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const random32 = () => crypto.getRandomValues(new Uint32Array(1))[0]!

/** A COMMIT or CONFIRM payload: a fresh tag, which the reply keeps, and the token, which it leaves out. */
function tagged(token: number): number[] {
  return [...le32(random32()), ...le32(token)]
}

/** CRC-16/CCITT-FALSE, as the VM's crc16(). */
export function crc16(data: Uint8Array): number {
  let crc = 0xffff
  for (const byte of data) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc
}

/**
 * Checks a compiled image (.slb) for its magic, length and checksum, so a file cut short can't be completed by
 * another program on its way. Returns why it's unusable, or null.
 */
export function checkImage(image: Uint8Array): string | null {
  if (image[0] !== BYTECODE_MAGIC[0] || image[1] !== BYTECODE_MAGIC[1])
    return 'not a compiled SuperLumi script'
  if (
    image.length < BYTECODE_HEADER_SIZE + 2 ||
    le16(image, 6) !== image.length ||
    crc16(image.subarray(0, image.length - 2)) !== le16(image, image.length - 2)
  )
    return 'the script is damaged or incomplete: its length or checksum is wrong'
  if (image[2] !== BYTECODE_VERSION)
    return `the script is bytecode version ${image[2]}, this app expects version ${BYTECODE_VERSION}`
  return null
}

export interface UploadCallbacks {
  /** Called once the keyboard waits for its confirm key(s) to be pressed. */
  waiting?: (info: { keys: 1 | 2 }) => void
  signal?: AbortSignal
}

export class SuperLumiClient {
  /** It answered a SuperLumi command. */
  private identified = false
  /** The last pending() found the blink shown long enough for the confirm keys to count. */
  private keysCount = false

  constructor(private readonly transport: Transport) {}

  private async command(command: Cmd, payload: ArrayLike<number> = []): Promise<Uint8Array> {
    // Byte 2 is the status in replies; requests leave it empty
    const packet = padPacket([RAW_HID_ID, command, 0, ...Array.from(payload)])
    const echoed = ECHOED[command] ?? 0
    const accept = (r: Uint8Array) => {
      if (r.length < 2) return false
      if (r[0] === RAW_HID_ID) {
        if (r[1] !== command) return false
        for (let i = 3; i < 3 + echoed; i++) if (r[i] !== packet[i]) return false
        return true
      }
      // Until the keyboard is known to have SuperLumi, VIA's "unhandled" echo of this request answers it
      return !this.identified && r[0] === VIA_UNHANDLED && r[1] === command
    }
    let reply: Uint8Array
    try {
      reply = await this.transport.exchange(packet, accept)
    } catch (e) {
      if (!this.identified && e instanceof Error && e.name === 'TimeoutError')
        throw new NotSuperLumiError()
      throw e
    }
    if (reply.length < 3 || reply[0] !== RAW_HID_ID || reply[1] !== command) {
      if (this.identified)
        throw new SuperLumiError('unexpected reply from the keyboard; is another program using it?')
      throw new NotSuperLumiError()
    }
    this.identified = true
    const status = reply[2] ?? 0
    if (status !== 0) throw new SuperLumiError(statusMessage(status), status, reply)
    return reply
  }

  async info(): Promise<SuperLumiInfo> {
    const r = await this.command(Cmd.Info)
    // A keymap that sends packets back as they are looks like SuperLumi with nothing filled in
    if (!r[3]) throw new NotSuperLumiError()
    if (r[3] !== PROTOCOL_VERSION)
      throw new SuperLumiError(
        `the keyboard speaks SuperLumi protocol ${r[3]}, this app ${PROTOCOL_VERSION}`,
      )
    const runtimeError = r[12] ?? 0
    return {
      protocol: r[3],
      maxImage: le16(r, 4),
      arena: le16(r, 6),
      leds: r[8] ?? 0,
      rows: r[9] ?? 0,
      cols: r[10] ?? 0,
      loaded: !!r[11],
      runtimeError: VM_ERRORS[runtimeError] ?? String(runtimeError),
      storage: !!r[13],
      active: !!r[14],
      bytecode: r[15] ?? 0,
      confirm: (r[16] ?? 0) as ConfirmMode,
    }
  }

  /**
   * Sends a compiled image and makes it the running script. If the keyboard wants it confirmed, checks that what it
   * waits with is this image, calls waiting() once the confirm keys count, and resolves once they're pressed; rejects
   * if it's cancelled.
   */
  async upload(
    image: Uint8Array,
    info: SuperLumiInfo,
    callbacks: UploadCallbacks = {},
  ): Promise<void> {
    await this.sendImage(image)
    try {
      await this.confirm(image, info, callbacks)
    } catch (e) {
      // Losing the keyboard from COMMIT on, it may be blinking for this upload, or after a restart for another
      // program's: whatever blinks, it isn't this program asking any more
      if (e instanceof DOMException && e.name === 'AbortError') throw e
      const lost =
        e instanceof SuperLumiError ? e.status === undefined && e.message !== DO_NOT_PRESS : true
      if (lost) {
        const message = e instanceof Error ? e.message : String(e)
        throw new SuperLumiError(`${message}; ${DO_NOT_PRESS_BLINKING}`)
      }
      throw e
    }
  }

  /** Commits the image sent, and if the keyboard waits for the confirm keys, sees it through (see upload()). */
  private async confirm(image: Uint8Array, info: SuperLumiInfo, callbacks: UploadCallbacks) {
    const { signal } = callbacks
    const token = await this.commit(signal)
    if (token === null) return
    // Other programs can write to the keyboard too; while it waits, nothing can change what it waits with
    let same = false
    try {
      const back = await this.read(image.length)
      same = back.length === image.length && back.every((b, i) => b === image[i])
    } catch (e) {
      if (!(e instanceof SuperLumiError)) throw e
    }
    if (!same) throw new SuperLumiError(DO_NOT_PRESS)
    // A press before the blink has shown long enough doesn't count, so ask for one once the keyboard says the keys
    // count; and not at all if the upload ended meanwhile (only then does the key blink for nothing)
    while ((await this.pending(token)) && !this.keysCount) {
      signal?.throwIfAborted()
      await sleep(CONFIRM_POLL_MS)
    }
    if (!this.keysCount) return
    callbacks.waiting?.({ keys: info.confirm === ConfirmMode.Keys ? 2 : 1 })
    // For as long as the keyboard says it waits: it gives up by itself after its own timeout
    while (await this.pending(token)) {
      signal?.throwIfAborted()
      await sleep(CONFIRM_POLL_MS)
    }
  }

  /** Sends an image to the keyboard (BEGIN and DATA), without committing it. */
  async sendImage(image: Uint8Array): Promise<void> {
    await this.command(Cmd.Begin, [image.length & 0xff, image.length >> 8])
    for (let offset = 0; offset < image.length; offset += CHUNK) {
      const chunk = image.subarray(offset, offset + CHUNK)
      await this.command(Cmd.Data, [offset & 0xff, offset >> 8, chunk.length, ...chunk])
    }
  }

  /** Commits the upload; returns its token if the keyboard waits for the confirm keys, null if it runs. */
  async commit(signal?: AbortSignal): Promise<number | null> {
    // Only this program knows the token: the keyboard leaves it out of its replies, which every program sees
    const token = random32()
    const deadline = performance.now() + COMMIT_RETRY_MS
    for (;;) {
      try {
        await this.command(Cmd.Commit, tagged(token))
        return null
      } catch (e) {
        if (!(e instanceof SuperLumiError)) throw e
        if (e.status === STATUS_PENDING) return token
        // Shortly after an upload ends, the keyboard takes no new one
        if (e.status !== STATUS_COOLDOWN || performance.now() > deadline) throw e
      }
      signal?.throwIfAborted()
      await sleep(CONFIRM_POLL_MS)
    }
  }

  /** Reads back the first `length` bytes of the upload. */
  async read(length: number): Promise<Uint8Array> {
    const data = new Uint8Array(length)
    for (let offset = 0; offset < length;) {
      const count = Math.min(CHUNK, length - offset)
      const reply = await this.command(Cmd.Read, [offset & 0xff, offset >> 8, count])
      if (reply.length < 6 + count)
        throw new SuperLumiError('the keyboard sent back less of the upload than asked')
      data.set(reply.subarray(6, 6 + count), offset)
      offset += count
    }
    return data
  }

  /**
   * True while the upload with this token waits for the confirm keys, false once it runs; rejects if it didn't start.
   * Also notes whether the blink has shown long enough for the keys to count.
   */
  async pending(token: number): Promise<boolean> {
    this.keysCount = false
    try {
      await this.command(Cmd.Confirm, tagged(token))
    } catch (e) {
      if (!(e instanceof SuperLumiError)) throw e
      if (e.status === STATUS_NO_SCRIPT)
        throw new SuperLumiError(
          'the keyboard moved on to another upload (or restarted): do not press the blinking key for it',
          e.status,
          e.reply,
        )
      if (e.status !== STATUS_PENDING) throw e
      this.keysCount = e.reply?.[7] === 1
      return true
    }
    return false
  }

  /** Saves the running script; with `image`, rejects if the script saved isn't that one. */
  async save(image?: Uint8Array): Promise<void> {
    const reply = await this.command(Cmd.Save)
    if (!image) return
    const n = image.length
    const expected = [n & 0xff, n >> 8, image[n - 2], image[n - 1]]
    if (expected.some((b, i) => reply[3 + i] !== b))
      throw new SuperLumiError(
        'the keyboard saved another script than this one (did it restart after the upload?); upload it again',
      )
  }

  /** Stops the running script and deletes the saved one. Resolves false if the keyboard can't save scripts. */
  async erase(): Promise<boolean> {
    try {
      await this.command(Cmd.Erase)
      return true
    } catch (e) {
      if (e instanceof SuperLumiError && e.status === STATUS_NO_STORAGE) return false
      throw e
    }
  }
}
