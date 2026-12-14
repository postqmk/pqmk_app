import { describe, expect, it } from 'vitest'

import { ViaClient, ViaUnhandledError } from '@/via/protocol'
import { FakeTransport } from './fakeTransport'

/** A keyboard with a 2-layer 2×3 keymap, handled like quantum/via.c. */
function fakeKeyboard() {
  const keymap = new Uint8Array(2 * 2 * 3 * 2).map((_, i) => i)
  const transport = new FakeTransport((p) => {
    const reply = Array.from(p)
    switch (p[0]) {
      case 0x01:
        reply[1] = 0x00
        reply[2] = 0x0d
        break
      case 0x11:
        reply[1] = 2
        break
      case 0x12: {
        const offset = (p[1]! << 8) | p[2]!
        reply.splice(4, p[3]!, ...keymap.subarray(offset, offset + p[3]!))
        break
      }
      case 0x05:
        keymap[((p[1]! * 2 + p[2]!) * 3 + p[3]!) * 2] = p[4]!
        keymap[((p[1]! * 2 + p[2]!) * 3 + p[3]!) * 2 + 1] = p[5]!
        break
      default:
        reply[0] = 0xff
    }
    // Another program's request is answered first: its reply must be skipped
    return [[0x12, 0x00, 0x99, 0x04, 0xaa], reply]
  })
  return { transport, keymap, via: new ViaClient(transport) }
}

describe('ViaClient', () => {
  it('reads the protocol version and layer count', async () => {
    const { via } = fakeKeyboard()
    expect(await via.getProtocolVersion()).toBe(13)
    expect(await via.getLayerCount()).toBe(2)
  })

  it('reads the keymap in chunks, big-endian', async () => {
    const { via, transport } = fakeKeyboard()
    const keymap = await via.readKeymap(2, 2, 3)
    expect(keymap[0]![0]).toEqual([0x0001, 0x0203, 0x0405])
    expect(keymap[1]![1]![2]).toBe(0x1617)
    expect(transport.sent.filter((p) => p[0] === 0x12)).toHaveLength(1)
  })

  it('writes keycodes', async () => {
    const { via, keymap } = fakeKeyboard()
    await via.setKeycode(1, 0, 2, 0x4129)
    expect(Array.from(keymap.subarray(16, 18))).toEqual([0x41, 0x29])
  })

  it('reports unhandled commands', async () => {
    const { via } = fakeKeyboard()
    await expect(via.getMacroCount()).rejects.toBeInstanceOf(ViaUnhandledError)
  })

  it('writes macros with the last byte guarded', async () => {
    const writes: [number, number[]][] = []
    const via = new ViaClient(
      new FakeTransport((p) => {
        if (p[0] === 0x0f) writes.push([(p[1]! << 8) | p[2]!, Array.from(p.subarray(4, 4 + p[3]!))])
        return [p]
      }),
    )
    await via.writeMacroBuffer(Uint8Array.of(65, 0, 66, 0), 64)
    expect(writes).toEqual([
      [63, [0xff]],
      [0, [65, 0, 66, 0]],
      [63, [0]],
    ])
  })
})
