import { describe, expect, it, vi } from 'vitest'

import {
  ConfirmMode,
  NotSuperLumiError,
  STATUS_PENDING,
  SuperLumiClient,
  SuperLumiError,
  checkImage,
  crc16,
} from '@/superlumi/protocol'
import { FakeTransport, type Reply } from './fakeTransport'

function image(body: number[]): Uint8Array {
  const length = 14 + body.length + 2
  const data = new Uint8Array(length)
  data.set([0x53, 0x4c, 3, 0, 0, 0, length & 0xff, length >> 8])
  data.set(body, 14)
  const crc = crc16(data.subarray(0, length - 2))
  data[length - 2] = crc & 0xff
  data[length - 1] = crc >> 8
  return data
}

describe('SuperLumi images', () => {
  it('uses CRC-16/CCITT-FALSE like the firmware', () => {
    expect(crc16(new TextEncoder().encode('123456789'))).toBe(0x29b1)
    expect(crc16(Uint8Array.from({ length: 40 }, (_, i) => i))).toBe(0x0476)
  })

  it('checks length and checksum', () => {
    const good = image([1, 2, 3])
    expect(checkImage(good)).toBeNull()
    expect(checkImage(good.subarray(0, good.length - 1))).toMatch(/damaged/)
    const bad = good.slice()
    bad[15] = 9
    expect(checkImage(bad)).toMatch(/damaged/)
  })
})

const INFO = [0xf5, 0, 0, 7, 0x00, 0x08, 0x00, 0x04, 121, 6, 17, 1, 0, 1, 1, 3, ConfirmMode.Keys]

const le32 = (p: Uint8Array, at: number) =>
  (p[at]! | (p[at + 1]! << 8) | (p[at + 2]! << 16) | (p[at + 3]! << 24)) >>> 0

/**
 * Firmware-like SuperLumi (protocol 7): takes an upload, waits for `confirmAfter` CONFIRM polls, then runs it. The
 * confirm keys count from the `keysCountAfter`th poll on.
 */
function fakeSuperLumi({ confirmAfter = 3, keysCountAfter = 1 } = {}) {
  let upload = new Uint8Array()
  let script = new Uint8Array()
  let token = 0
  let polls = 0
  const transport = new FakeTransport((p): Reply[] => {
    if (p[0] !== 0xf5) return [[0xff, ...p.subarray(1)]]
    const reply = Array.from(p)
    switch (p[1]) {
      case 0:
        return [INFO]
      case 1:
        upload = new Uint8Array(p[3]! | (p[4]! << 8))
        break
      case 2:
        upload.set(p.subarray(6, 6 + p[5]!), p[3]! | (p[4]! << 8))
        break
      case 3:
        // The reply keeps the tag (3-6) and leaves out the token (7-10)
        token = le32(p, 7)
        reply.fill(0, 7, 11)
        reply[2] = STATUS_PENDING
        break
      case 7: {
        const offset = p[3]! | (p[4]! << 8)
        reply.splice(6, p[5]!, ...upload.subarray(offset, offset + p[5]!))
        break
      }
      case 6: {
        const asked = le32(p, 7)
        reply.fill(0, 7, 11)
        if (asked !== token) reply[2] = 0x83
        else if (polls++ < confirmAfter) {
          reply[2] = STATUS_PENDING
          reply[7] = polls > keysCountAfter ? 1 : 0
        } else script = upload
        break
      }
      case 4: {
        const n = script.length
        reply.splice(3, 4, n & 0xff, n >> 8, script[n - 2] ?? 0, script[n - 1] ?? 0)
        break
      }
    }
    // VIA's reply to someone else comes first, and for requests whose replies echo them, a reply to another
    // program's request of the same kind
    if (p[1] === 4 || p[1] === 5) return [[0x01, 0, 13], reply]
    const other = [...reply]
    other[3] = (other[3]! + 1) & 0xff
    return [[0x01, 0, 13], other, reply]
  })
  return {
    transport,
    uploaded: () => upload,
    pollsSoFar: () => polls,
    client: new SuperLumiClient(transport),
  }
}

async function uploadWithTimers(
  client: SuperLumiClient,
  img: Uint8Array,
  waiting = vi.fn<(info: { keys: 1 | 2 }) => void>(),
) {
  vi.useFakeTimers()
  try {
    const info = await client.info()
    const done = client.upload(img, info, { waiting })
    await vi.runAllTimersAsync()
    await done
  } finally {
    vi.useRealTimers()
  }
}

describe('SuperLumiClient', () => {
  it('reads the keyboard’s info', async () => {
    const { client } = fakeSuperLumi()
    expect(await client.info()).toMatchObject({
      protocol: 7,
      maxImage: 2048,
      arena: 1024,
      leds: 121,
      rows: 6,
      cols: 17,
      loaded: true,
      runtimeError: 'ok',
      storage: true,
      active: true,
      bytecode: 3,
      confirm: ConfirmMode.Keys,
    })
  })

  it('says which protocol a keyboard of another version speaks', async () => {
    const old = [...INFO]
    old[3] = 4
    const client = new SuperLumiClient(new FakeTransport(() => [old]))
    await expect(client.info()).rejects.toThrow(
      'the keyboard speaks SuperLumi protocol 4, this app 7',
    )
  })

  it('knows a keyboard without SuperLumi by VIA’s unhandled echo', async () => {
    const client = new SuperLumiClient(new FakeTransport((p) => [[0xff, ...p.subarray(1)]]))
    await expect(client.info()).rejects.toBeInstanceOf(NotSuperLumiError)
  })

  it('uploads, checks what waits, and asks for the keys once they count', async () => {
    const { client, uploaded, pollsSoFar } = fakeSuperLumi({ confirmAfter: 4, keysCountAfter: 2 })
    const img = image(Array.from({ length: 60 }, (_, i) => i))
    let pollsWhenAsked = -1
    const waiting = vi.fn<(info: { keys: 1 | 2 }) => void>(() => {
      pollsWhenAsked = pollsSoFar()
    })
    await uploadWithTimers(client, img, waiting)
    expect(Array.from(uploaded())).toEqual(Array.from(img))
    expect(waiting).toHaveBeenCalledWith({ keys: 2 })
    expect(pollsWhenAsked).toBe(3)
  })

  it('doesn’t ask for the keys if the script runs before they count', async () => {
    const { client } = fakeSuperLumi({ confirmAfter: 1, keysCountAfter: 5 })
    const waiting = vi.fn<(info: { keys: 1 | 2 }) => void>()
    await uploadWithTimers(client, image([1, 2, 3]), waiting)
    expect(waiting).not.toHaveBeenCalled()
  })

  it('keeps the token out of everything but its own requests', async () => {
    const { client, transport } = fakeSuperLumi()
    await uploadWithTimers(client, image([1, 2, 3]))
    const commits = transport.sent.filter((p) => p[0] === 0xf5 && (p[1] === 3 || p[1] === 6))
    const tokens = new Set(commits.map((p) => le32(p, 7)))
    const tags = new Set(commits.map((p) => le32(p, 3)))
    expect(tokens.size).toBe(1)
    expect(tags.size).toBe(commits.length)
  })

  it('checks that the keyboard saved the script it was sent', async () => {
    const { client } = fakeSuperLumi()
    const img = image([1, 2, 3])
    await uploadWithTimers(client, img)
    await expect(client.save(img)).resolves.toBeUndefined()
    await expect(client.save(image([4, 5, 6]))).rejects.toThrow(/saved another script/)
  })

  it('reports keyboard errors', async () => {
    const client = new SuperLumiClient(
      new FakeTransport((p) => [p[1] === 0 ? INFO : [0xf5, p[1]!, 0x86]]),
    )
    await client.info()
    await expect(client.save()).rejects.toThrow(SuperLumiError)
    await expect(client.save()).rejects.toThrow(/lighting is off/)
  })
})
