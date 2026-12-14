import { TimeoutError, padPacket, type ReplyFilter, type Transport } from '@/hid/transport'

export type Reply = Uint8Array | number[]

/**
 * A transport whose handler returns the reports the keyboard would send for a packet (replies to other programs
 * included); records what was sent.
 */
export class FakeTransport implements Transport {
  sent: Uint8Array[] = []

  constructor(private readonly handler: (packet: Uint8Array) => Reply[]) {}

  async exchange(packet: Uint8Array, accept: ReplyFilter): Promise<Uint8Array> {
    this.sent.push(packet.slice())
    for (const r of this.handler(packet.slice())) {
      const reply = padPacket(r)
      if (accept(reply)) return reply
    }
    throw new TimeoutError()
  }

  async send(packet: Uint8Array): Promise<void> {
    this.sent.push(packet.slice())
  }
}
