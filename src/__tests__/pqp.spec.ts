// @vitest-environment node
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, it, expect, vi } from 'vitest'

import { PqpSimulator } from '@/dev/pqpSimulator'
import { SIMULATED_DEVICE, SimulatedKeyboard } from '@/dev/simulator'
import { TimeoutError, WebHidTransport } from '@/hid/transport'
import { KEYCODES_VERSION, keycodesVersionString, parseKeycode } from '@/keycodes'
import { decodeMap, encodeMap, physicalLayout } from '@/pqp/description'
import { Session, type Progress } from '@/pqp/session'
import { decodeValue, encodeValue, supported, visible, type Setting } from '@/pqp/settings'
import { useConnectionStore } from '@/stores/connection'
import { useKeymapStore } from '@/stores/keymap'
import { useMacrosStore } from '@/stores/macros'
import { useSuperLumiStore } from '@/stores/superlumi'

const target = { ...SIMULATED_DEVICE, vendorId: 0x1111, productId: 0x2222 } as HIDDevice
async function connected(sim = new PqpSimulator(0)) {
  const connection = useConnectionStore()
  await connection.connect(target, sim)
  expect(connection.error).toBeNull()
  expect(connection.ready).toBe(true)
  return connection.pqp!
}
beforeEach(() => {
  setActivePinia(createPinia())
})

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
  it('discovers a board with unknown USB IDs, then reconnects to legacy VIA', async () => {
    const session = await connected()
    const c = useConnectionStore()
    expect(c.via).toBeNull()
    expect(c.layout?.keys.find((k) => k.encoder === 0)).toMatchObject({ row: 3, col: 14, x: 18.75 })
    expect(c.definition?.customKeycodes?.[2]?.name).toBe('SL_NEXT')
    expect(useSuperLumiStore().info).toMatchObject({
      storage: true,
      rows: 6,
      cols: 17,
      maxImage: 2048,
      bytecode: 3,
    })
    expect(session.has('power')).toBe(true)
    const legacy = new SimulatedKeyboard()
    await c.connect(SIMULATED_DEVICE, legacy)
    expect(c.error).toBeNull()
    expect(c.protocolVersion).toBe(13)
    expect(c.pqp).toBeNull()
    const map = useKeymapStore()
    await map.setKeycode({ row: 0, col: 0 }, 0x1234)
    expect(map.dirty).toBe(false)
    await map.load()
    expect(map.keycodeAt(0, 0, 0)).toBe(0x1234)
    await expect(session.power()).rejects.toThrow('Disconnected')
  })
  it('exports the simulated R87 Pro slot keys identically over PQP and VIA', async () => {
    const c = useConnectionStore()
    const map = useKeymapStore()
    for (const sim of [new PqpSimulator(0), new SimulatedKeyboard()]) {
      await c.connect(SIMULATED_DEVICE, sim)
      expect(c.error).toBeNull()
      const version = c.pqp?.doc.keymap.version ?? keycodesVersionString(c.keycodesVersion!)
      expect(version).toBe(KEYCODES_VERSION)
      const fn = map.exportLayout().layers[1]!
      expect(fn[14]).toBe('RM_EDIT')
      expect(fn.slice(18, 21)).toEqual(['RM_SLT1', 'RM_SLT2', 'RM_SLT3'])
      expect(fn[38]).toBe('RM_CLR')
    }
  })
  it('matches blobs by subsystem, ID and firmware format', async () => {
    const session = await connected()
    const rules = session.blob(8, 0)!
    expect(rules.format).toBe('volatile-rules-v1')
    rules.format = 'slb'
    expect(session.blob(8, 0)).toBeUndefined()
    expect(session.writable(4, 0)).toBe(true)
  })
  it('falls back on silence only for the initial HELLO', async () => {
    const legacy = new SimulatedKeyboard()
    vi.spyOn(legacy, 'exchange').mockRejectedValueOnce(new TimeoutError())
    const c = useConnectionStore()
    await c.connect(target, legacy)
    expect(c.status).toBe('no-definition')
    const sim = new PqpSimulator()
    const exchange = sim.exchange.bind(sim)
    const spy = vi.spyOn(sim, 'exchange').mockImplementation(async (p, accept) => {
      if (p[5] === 1) throw new TimeoutError()
      return exchange(p, accept)
    })
    await c.connect(target, sim)
    expect(c.status).toBe('error')
    expect(spy.mock.calls.every(([p]) => p[0] === 0xf1)).toBe(true)
  })
  it('rejects corrupt descriptions without a VIA probe', async () => {
    const sim = new PqpSimulator()
    const exchange = sim.exchange.bind(sim)
    const spy = vi.spyOn(sim, 'exchange').mockImplementation(async (p, accept) => {
      const r = await exchange(p, accept)
      if (p[5] === 0) r[19] = r[19]! ^ 1
      return r
    })
    const c = useConnectionStore()
    await c.connect(SIMULATED_DEVICE, sim)
    expect(c.error).toMatch(/digest/)
    expect(spy.mock.calls.every(([p]) => p[0] === 0xf1)).toBe(true)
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
  it('batches edits until Apply and verifies the stored map', async () => {
    const sim = new PqpSimulator(0)
    const session = await connected(sim)
    const map = useKeymapStore()
    const before = await session.readMap()
    const spy = vi.spyOn(sim, 'exchange')
    await map.setKeycode({ row: 0, col: 0 }, 0xabcd)
    await map.setEncoder(0, true, 0x1234)
    await map.undo()
    expect(map.encoderAt(0, 0, true)).toBe(parseKeycode('KC_VOLU'))
    await map.redo()
    expect(map.dirty).toBe(true)
    expect(spy).not.toHaveBeenCalled()
    await map.applyMap()
    expect(map.dirty).toBe(false)
    before.set([0xcd, 0xab])
    before.set([0x34, 0x12], 1020)
    expect(await session.readMap()).toEqual(before)
    expect(spy.mock.calls.filter(([p]) => p[5] === 13)).toHaveLength(1)
  })
  it('refuses to overwrite a changed map or edit a fixed profile', async () => {
    const session = await connected()
    const map = useKeymapStore()
    const data = await session.readMap()
    data[0] = 77
    await session.writeMap(0, data)
    await map.setKeycode({ row: 0, col: 0 }, 0xabcd)
    await expect(map.applyMap()).rejects.toThrow('changed')
    expect(map.dirty).toBe(true)
    session.blob(2, 0)!.write = false
    await expect(session.writeMap(0, data)).rejects.toThrow('does not support')
  })
  it('restores a layout and padded macros under one confirmation', async () => {
    const sim = new PqpSimulator(0)
    const session = await connected(sim)
    const map = useKeymapStore()
    const layout = map.exportLayout()
    layout.layers[0]![0] = 'KC_A'
    layout.macros = ['Hello']
    const spy = vi.spyOn(sim, 'exchange')
    await map.importLayout(layout)
    expect(map.keycodeAt(0, 0, 0)).toBe(parseKeycode('KC_A'))
    expect(useMacrosStore().asText()[0]).toBe('Hello')
    const data = await session.readMap(1)
    expect(data.length).toBe(351)
    expect(data.at(-1)).toBe(0)
    expect(spy.mock.calls.filter(([p]) => p[5] === 13)).toHaveLength(1)
  })
  it('imports the old VIA custom labels and exports portable keyboard slots', async () => {
    const c = useConnectionStore()
    await c.connect(SIMULATED_DEVICE, new PqpSimulator(0))
    const map = useKeymapStore()
    const layout = map.exportLayout()
    delete layout.pqp
    layout.layers[0]![0] = 'Bat?'
    layout.layers[0]![1] = 'Slot_1'
    layout.layers[0]![2] = 'Edit'
    await map.importLayout(layout)
    expect(map.keycodeAt(0, 0, 0)).toBe(0x7e01)
    expect(map.exportLayout().layers[0]!.slice(0, 3)).toEqual(['QK_KB_1', 'QK_KB_3', 'QK_KB_6'])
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
  it.each([
    [undefined, 2000],
    [{ timeoutMs: 60000, cooldownMs: 3750 }, 3750],
  ] as const)('waits for the confirmation cooldown with timing %j', async (timing, cooldown) => {
    const sim = new PqpSimulator(0)
    sim.timing = timing
    const session = await connected(sim)
    vi.useFakeTimers()
    try {
      await session.resetMap()
      const exchange = vi.spyOn(sim, 'exchange')
      const next = session.resetMap()
      await vi.advanceTimersByTimeAsync(cooldown - 1)
      expect(exchange).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(101)
      await next
      expect(exchange).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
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
describe('Connection, power and settings', () => {
  it('shows only a verified prompt and serializes host changes with status reads', async () => {
    const sim = new PqpSimulator(1)
    sim.power = [2, 2, 255, 1, 255, 4]
    await sim.open()
    const progress: Progress[] = []
    const session = (await Session.connect(
      sim,
      (p) => progress.push(p),
      () => true,
    ))!
    expect(await session.power()).toEqual({
      host: 2,
      profile: 2,
      battery: null,
      level: 1,
      charge: 255,
      wake: 4,
    })
    expect(() => session.selectHost(2, 0, true)).toThrow('Invalid host selection')
    expect(() => session.selectHost(4, 1, false)).toThrow('Invalid host selection')
    expect(() => session.selectHost(3, 3, false)).toThrow('Invalid host selection')
    const spy = vi.spyOn(sim, 'exchange')
    const [, state] = await Promise.all([session.selectHost(3, 1, true), session.power()])
    expect(Array.from(spy.mock.calls[0]![0].subarray(8, 11))).toEqual([3, 1, 1])
    expect(progress.map((p) => p?.ready)).toEqual([false, true, undefined])
    expect(state).toMatchObject({ host: 3, profile: 1 })
  })
  it('handles volatile and persistent settings using their advertised types', async () => {
    const session = await connected()
    const sleep = session.sub(5)!.settings![0]!
    const max = sleep.max!
    expect(await session.setting(5, sleep, 'set', [max])).toEqual([max])
    expect(() => session.setting(5, sleep, 'set', [max + 1])).toThrow('Invalid Idle sleep')
    expect(() => session.setting(5, sleep, 'save', [1000])).toThrow('Unsupported setting')
    expect(() => session.setting(5, sleep, 'set', [999])).toThrow('Invalid Idle sleep')
    const brightness = session.sub(3)!.settings![1]!
    const hsv = session.sub(3)!.settings![3]!
    await session.setting(3, brightness, 'set', [100])
    await expect(session.setting(3, brightness, 'save', [110])).rejects.toThrow('BUSY')
    expect((await session.setting(3, hsv, 'get'))[2]).toBe(100)
    expect(await session.setting(3, brightness, 'revert')).toEqual([120])
    expect(await session.setting(7, session.sub(7)!.settings![0]!, 'set', [175])).toEqual([175])
  })
  it('preserves signed values, skips unknown controls and resolves conditions', () => {
    const s: Setting = {
      id: 1,
      name: 'offset',
      label: 'Offset',
      type: 'i16',
      access: 'volatile',
      consent: 'open',
      min: -100,
      step: 5,
      visible_if: { setting: 3, op: 'in', value: [2, 4] },
    }
    expect(decodeValue(s, encodeValue(s, [-10]))).toEqual([-10])
    expect(() => encodeValue(s, [-9])).toThrow('Invalid Offset')
    expect(visible(s, { 3: [4] })).toBe(true)
    expect(visible(s, {})).toBe(false)
    expect(supported({ ...s, consent: 'other' } as unknown as Setting)).toBe(false)
  })
})
