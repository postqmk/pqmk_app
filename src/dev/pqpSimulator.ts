import type { DeviceTransport, ReplyFilter } from '@/hid/transport'
import { parseKeycode } from '@/keycodes'
import { crc16 } from '@/superlumi/protocol'
import { sampleKeymap } from './simulator'
import metadata from './r87-pqp.json'

// Exercise the real discovery, gzip, chunking and confirmation paths in development.
export class PqpSimulator implements DeviceTransport {
  private description = new Uint8Array()
  private hello = new Uint8Array(22)
  private map = new Uint8Array(1041)
  private macros = new Uint8Array(351)
  private script = new Uint8Array()
  private staged = new Uint8Array()
  private target = 0
  private pending?: () => void
  private token = 0
  private polls = 0
  timing?: { timeoutMs: number; cooldownMs: number }
  power = [2, 1, 73, 0, 1, 1]
  private live = new Map<number, number[]>([
    [301, [1, 0]],
    [302, [120]],
    [303, [95]],
    [304, [136, 255, 120]],
    [305, [1, 0]],
    [306, [110]],
    [307, [180]],
    [308, [220, 255, 110]],
    [501, [96, 234, 0, 0]],
    [701, [200, 0]],
    [12801, [0]],
  ])
  private saved = new Map(this.live)

  constructor(readonly waitPolls = 14) {
    this.reset()
  }
  private reset() {
    this.map.fill(0)
    const view = new DataView(this.map.buffer)
    sampleKeymap().forEach((code, i) => view.setUint16(2 * i, code, true))
    view.setUint16(1020, parseKeycode('KC_VOLU'), true)
    view.setUint16(1022, parseKeycode('KC_VOLD'), true)
  }
  async open() {
    const raw = new TextEncoder().encode(JSON.stringify(metadata))
    const zipped = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))
    this.description = new Uint8Array(await new Response(zipped).arrayBuffer())
    this.hello.set([1, 0, 32, 0, 1, 24, 0, 8])
    this.hello.set(
      new Uint8Array(await crypto.subtle.digest('SHA-256', this.description)).slice(0, 12),
      10,
    )
  }
  async send() {}
  async close() {}

  async exchange(p: Uint8Array, accept: ReplyFilter) {
    const r = p.slice()
    r.fill(0, 6)
    r[1] = 1
    const reply = (bytes: ArrayLike<number> = [], status = 0) => {
      r[6] = status
      r[7] = bytes.length
      r.set(bytes, 8)
      if (!accept(r)) throw Error('Simulator reply rejected')
      return r
    }
    const data = p.slice(8, 8 + p[7]!)
    const view = new DataView(data.buffer)
    const wait = (apply: () => void) => {
      this.pending = apply
      this.token = view.getUint32(data.length - 4, true)
      this.polls = 0
      if (!this.timing) return reply([], 4)
      const timing = new DataView(new ArrayBuffer(8))
      timing.setUint32(0, this.timing.timeoutMs, true)
      timing.setUint32(4, this.timing.cooldownMs, true)
      return reply(new Uint8Array(timing.buffer), 4)
    }
    const id = data[0]! * 256 + data[1]!
    switch (p[4]! * 256 + p[5]!) {
      case 0:
        return reply(this.hello)
      case 1: {
        const start = view.getUint16(0, true)
        const entries = metadata.subsystems.slice(start, start + 4)
        const next =
          start + entries.length === metadata.subsystems.length ? 65535 : start + entries.length
        return reply([
          next,
          next >> 8,
          entries.length,
          5,
          ...entries.flatMap((s) => [s.id, ...s.version, s.capabilities, s.capabilities >> 8]),
        ])
      }
      case 2:
      case 3: {
        const blob = new Map([
          [0, this.description],
          [1, this.staged],
          [512, this.map],
          [513, this.macros],
          [514, Uint8Array.of(...this.map, ...this.macros)],
          [1024, this.script],
        ]).get(id)
        if (!blob) return reply([], 1)
        if (p[5] === 3) {
          const offset = view.getUint32(2, true)
          return reply(blob.slice(offset, offset + data[6]!))
        }
        const decoded = id ? blob.length : new TextEncoder().encode(JSON.stringify(metadata)).length
        return reply([
          blob.length,
          blob.length >> 8,
          0,
          0,
          decoded,
          decoded >> 8,
          0,
          0,
          +!id,
          id < 2 ? 1 : 3,
        ])
      }
      case 4:
      case 5:
      case 6:
      case 7: {
        const key = data[0]! * 100 + view.getUint16(1, true)
        const live = this.live.get(key)
        if (!live) return reply([], 1)
        const value = Array.from(data.subarray(3, 3 + live.length))
        if (p[5] === 6 && String(value) !== String(live)) return reply([], 3)
        if (key === 701 && p[5] === 5) return wait(() => this.live.set(key, value))
        const table = p[5] === 6 ? this.saved : this.live
        if (p[5] === 7) table.set(key, this.saved.get(key)!)
        if (p[5] === 5 || p[5] === 6) table.set(key, value)
        if ([302, 306].includes(key))
          table.set(key + 2, [...table.get(key + 2)!.slice(0, 2), table.get(key)![0]!])
        if ([304, 308].includes(key)) table.set(key - 2, [table.get(key)![2]!])
        return reply(this.live.get(key))
      }
      case 10:
        if (!this.pending || view.getUint32(0, true) !== this.token) return reply([], 5)
        if (this.polls++ < this.waitPolls) return reply([1], 4)
        this.pending()
        this.pending = undefined
        return reply()
      case 11:
        this.staged = new Uint8Array(view.getUint16(2, true))
        this.target = id
        return reply()
      case 12:
        this.staged.set(data.slice(2), view.getUint16(0, true))
        return reply()
      case 13:
        if (crc16(this.staged) !== view.getUint16(0, true)) return reply([], 2)
        return wait(() => {
          if (this.target === 512 || this.target === 514) this.map.set(this.staged.slice(0, 1041))
          if (this.target === 513 || this.target === 514) this.macros.set(this.staged.slice(-351))
          if (this.target === 1024) this.script = this.staged
        })
      case 512:
        return wait(() => this.reset())
      case 1024:
        return reply([0, 8, 0, 4, 121, 6, 17, +!!this.script.length, 0, 1, 1, 3, 3])
      case 1025:
        return wait(() => {})
      case 1026:
        return wait(() => {
          this.script = new Uint8Array()
        })
      case 1280:
        return reply(this.power)
      case 1281:
        return wait(() => {
          this.power[0] = data[0]!
          if (data[0] === 3) this.power[1] = data[1]!
        })
      default:
        return reply([], 1)
    }
  }
}
