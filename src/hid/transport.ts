/**
 * Raw HID transport. QMK's raw HID interface (used by VIA and SuperLumi) usually exchanges 32-byte reports without a report
 * ID. Every program that has the keyboard open sees every reply, so each exchange says which replies answer it.
 */

export const PACKET_SIZE = 32

/** The raw HID interface QMK uses for VIA and raw_hid_receive(). */
export const RAW_HID_USAGE_PAGE = 0xff60
export const RAW_HID_USAGE = 0x61

export class TransportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TransportError'
  }
}

export class TimeoutError extends TransportError {
  constructor() {
    super('No reply from the keyboard')
    this.name = 'TimeoutError'
  }
}

export type ReplyFilter = (reply: Uint8Array) => boolean

export interface Transport {
  readonly reportSize?: number
  /** Sends a packet and resolves with the first report for which accept() is true. */
  exchange(packet: Uint8Array, accept: ReplyFilter, timeoutMs?: number): Promise<Uint8Array>
  /** Sends a packet without waiting for a reply. */
  send(packet: Uint8Array): Promise<void>
}

/** A transport the connection opens and closes. */
export interface DeviceTransport extends Transport {
  open(): Promise<void>
  close(): Promise<void>
}

export function padPacket(bytes: ArrayLike<number>): Uint8Array {
  if (bytes.length > PACKET_SIZE)
    throw new TransportError(`Packet too long (${bytes.length} bytes)`)
  const packet = new Uint8Array(PACKET_SIZE)
  packet.set(bytes)
  return packet
}

/** Serialises exchanges so that replies of concurrent requests can't be confused. */
export class Mutex {
  private tail: Promise<unknown> = Promise.resolve()

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task)
    this.tail = result.catch(() => undefined)
    return result
  }
}

export class WebHidTransport implements DeviceTransport {
  private readonly listeners = new Set<(data: Uint8Array) => void>()
  private readonly mutex = new Mutex()

  readonly reportSize: number
  constructor(readonly device: HIDDevice) {
    const raw = device.collections.find(
      (c) => c.usagePage === RAW_HID_USAGE_PAGE && c.usage === RAW_HID_USAGE,
    )
    const report = raw?.outputReports?.find((r) => !r.reportId)
    const bits = report?.items?.reduce(
      (sum, item) => sum + (item.reportSize ?? 0) * (item.reportCount ?? 0),
      0,
    )
    this.reportSize = bits ? Math.ceil(bits / 8) : PACKET_SIZE
    if (this.reportSize < PACKET_SIZE || this.reportSize > 65535)
      throw new TransportError('Unsupported raw HID report size')
  }

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open()
    this.device.addEventListener('inputreport', this.onInputReport)
  }

  async close(): Promise<void> {
    this.device.removeEventListener('inputreport', this.onInputReport)
    this.listeners.clear()
    if (this.device.opened) await this.device.close()
  }

  private readonly onInputReport = (event: HIDInputReportEvent) => {
    const data = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength)
    for (const listener of this.listeners) listener(data)
  }

  send(packet: Uint8Array): Promise<void> {
    return this.mutex.run(() => this.write(packet))
  }

  private async write(packet: Uint8Array): Promise<void> {
    try {
      const bytes = new Uint8Array(this.reportSize)
      bytes.set(packet)
      await this.device.sendReport(0, bytes)
    } catch (e) {
      throw new TransportError(
        `Lost the connection to the keyboard (unplugged, or switched to another connection): ${String(e)}`,
      )
    }
  }

  exchange(packet: Uint8Array, accept: ReplyFilter, timeoutMs = 1000): Promise<Uint8Array> {
    return this.mutex.run(
      () =>
        new Promise<Uint8Array>((resolve, reject) => {
          const done = () => {
            clearTimeout(timer)
            this.listeners.delete(listener)
          }
          const listener = (data: Uint8Array) => {
            if (!accept(data)) return
            done()
            resolve(data.slice())
          }
          const timer = setTimeout(() => {
            done()
            reject(new TimeoutError())
          }, timeoutMs)
          this.listeners.add(listener)
          this.write(packet).catch((e: unknown) => {
            done()
            reject(e)
          })
        }),
    )
  }
}

export function isWebHidSupported(): boolean {
  return typeof navigator !== 'undefined' && 'hid' in navigator
}

export function isRawHidInterface(device: HIDDevice): boolean {
  return device.collections.some(
    (c) => c.usagePage === RAW_HID_USAGE_PAGE && c.usage === RAW_HID_USAGE,
  )
}
