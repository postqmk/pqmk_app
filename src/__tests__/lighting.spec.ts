import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useConnectionStore } from '@/stores/connection'
import { useLightingStore } from '@/stores/lighting'
import type { MenuItem } from '@/via/menus'
import type { ViaClient } from '@/via/protocol'

const brightness: MenuItem = {
  label: 'Brightness',
  type: 'range',
  options: [0, 255],
  content: ['id_qmk_rgb_matrix_brightness', 3, 1],
}
const speed: MenuItem = {
  label: 'Speed',
  type: 'range',
  options: [0, 255],
  content: ['id_qmk_rgb_matrix_speed', 3, 3],
}

function connect() {
  const via = {
    setCustomValue: vi.fn<(channel: number, id: number, value: number[]) => Promise<void>>(
      async () => undefined,
    ),
    saveCustom: vi.fn<(channel: number) => Promise<void>>(async () => undefined),
  }
  useConnectionStore().via = via as unknown as ViaClient
  return via
}

describe('lighting saves', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('sends changes at once and saves them once they rest', async () => {
    const via = connect()
    const lighting = useLightingStore()
    for (const v of [10, 20, 30]) {
      await lighting.set(brightness, [v, 0])
      await vi.advanceTimersByTimeAsync(300)
    }
    await lighting.set(speed, [40, 0])
    expect(via.setCustomValue).toHaveBeenCalledTimes(4)
    expect(via.saveCustom).not.toHaveBeenCalled()
    expect(lighting.unsaved).toEqual([3])

    await vi.advanceTimersByTimeAsync(1000)
    expect(via.saveCustom).toHaveBeenCalledTimes(1)
    expect(via.saveCustom).toHaveBeenCalledWith(3)
    expect(lighting.unsaved).toEqual([])
  })

  it('saves at once when asked, and not again later', async () => {
    const via = connect()
    const lighting = useLightingStore()
    await lighting.set(brightness, [50, 0])
    await lighting.save()
    expect(via.saveCustom).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2000)
    expect(via.saveCustom).toHaveBeenCalledTimes(1)
  })

  it('keeps what failed to save for the next save', async () => {
    const via = connect()
    const lighting = useLightingStore()
    via.saveCustom.mockRejectedValueOnce(new Error('gone'))
    await lighting.set(brightness, [60, 0])
    await expect(lighting.save()).rejects.toThrow('gone')
    expect(lighting.unsaved).toEqual([3])
    await lighting.save()
    expect(via.saveCustom).toHaveBeenCalledTimes(2)
    expect(lighting.unsaved).toEqual([])
  })
})
