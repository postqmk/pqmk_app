// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'

import { PqpSimulator } from '@/dev/pqpSimulator'
import { SIMULATED_DEVICE } from '@/dev/simulator'
import { WebHidTransport } from '@/hid/transport'
import { decodeMap, encodeMap, physicalLayout } from '@/pqp/description'
import { Session, type Progress } from '@/pqp/session'

const target = { ...SIMULATED_DEVICE, vendorId: 0x1111, productId: 0x2222 } as HIDDevice
async function connected() {
  const sim = new PqpSimulator(0)
  await sim.open()
  return (await Session.connect(
    sim,
    () => {},
    () => true,
  ))!
}

describe('PQP and VIA', () => {
  it('uses the unnumbered raw HID report width', () => {
    const device = {
      ...target,
      collections: [
        {
          usagePage: 0xff60,
          usage: 0x61,
          outputReports: [{ reportId: 0, items: [{ reportSize: 8, reportCount: 64 }] }],
        },
      ],
    } as HIDDevice
    expect(new WebHidTransport(device).reportSize).toBe(64)
  })
  it('keeps early R87 descriptions usable and limits the fix to the affected board', async () => {
    const { doc } = await connected()
    const early = structuredClone(doc)
    early.encoder_positions = [{ x: 16, y: 3.25, press: [3, 13] }]
    early.layouts.LAYOUT!.find((k) => k.matrix.join() === '3,14')!.x = 17.25
    expect(physicalLayout(early).keys.find((k) => k.encoder === 0)).toMatchObject({
      col: 14,
      x: 18.75,
    })
    early.keyboard.path = 'another'
    expect(physicalLayout(early).keys.find((k) => k.encoder === 0)).toMatchObject({
      col: 13,
      x: 16,
    })
  })
})
describe('PQP edits', () => {
  it('round-trips layout, matrix holes and clockwise-first encoder words', async () => {
    const { doc } = await connected()
    const small = {
      ...doc,
      keymap: { ...doc.keymap, layers: 1 },
      matrix: { rows: 1, cols: 2 },
      layout_options: ['ANSI', 'ISO'],
    }
    const data = Uint8Array.of(0xab, 0xcd, 0, 0, 1, 2, 3, 4, 1)
    const map = decodeMap(small, data)
    expect(map).toEqual({ keymap: [[[0xcdab, 0]]], encoders: [[[0x403, 0x201]]], options: [1] })
    expect(encodeMap(map)).toEqual(data)
    expect(() => decodeMap(small, data.slice(1))).toThrow('Invalid PQP keymap')
    data[8] = 2
    expect(() => decodeMap(small, data)).toThrow('Invalid PQP keymap')
  })
  it('never prompts for changed staging content', async () => {
    const sim = new PqpSimulator(1)
    await sim.open()
    const progress: Progress[] = []
    const session = (await Session.connect(
      sim,
      (p) => progress.push(p),
      () => true,
    ))!
    const exchange = sim.exchange.bind(sim)
    vi.spyOn(sim, 'exchange').mockImplementation(async (p, accept) => {
      const r = await exchange(p, accept)
      if (p[5] === 3 && p[8] === 0 && p[9] === 1) r[8] = 99
      return r
    })
    await expect(session.writeMap(1, new Uint8Array(351))).rejects.toThrow('Staged content differs')
    expect(progress.some((p) => p?.ready)).toBe(false)
    expect(progress.at(-1)).toBeNull()
  })
  it('checks the running script before separate save confirmation', async () => {
    const session = await connected()
    vi.useFakeTimers()
    try {
      await session.upload(Uint8Array.of(1, 2, 3))
      vi.advanceTimersByTime(2100)
      await expect(session.save(Uint8Array.of(1, 2, 4))).rejects.toThrow('changed')
      await session.save(Uint8Array.of(1, 2, 3))
      expect((await session.info()).loaded).toBe(true)
      vi.advanceTimersByTime(2100)
      await session.erase()
      expect((await session.info()).loaded).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})
