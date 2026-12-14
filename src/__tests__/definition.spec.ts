import { describe, expect, it } from 'vitest'

import r87 from '@/definitions/royal_kludge_r87pro_tri_mode.json'
import { evaluateCondition } from '@/via/condition'
import {
  buildLayout,
  layoutBounds,
  layoutOptions,
  packLayoutOptions,
  unpackLayoutOptions,
  validateDefinition,
  visibleKeys,
  type ViaDefinition,
} from '@/via/definition'
import { parseKle } from '@/via/kle'
import { decodeValue, encodeValue, menuItems, resolveMenus } from '@/via/menus'

describe('KLE', () => {
  it('places keys like kle-serial', () => {
    const keys = parseKle([[{ y: 0.25 }, '0,0', { x: 0.25, w: 2 }, '0,1'], ['1,0']])
    expect(keys.map((k) => [k.x, k.y, k.w])).toEqual([
      [0, 0.25, 1],
      [1.25, 0.25, 2],
      [0, 1.25, 1],
    ])
  })

  it('reorders legends for the alignment', () => {
    const [key] = parseKle([['3,14\n\n\n0,1\n\n\n\n\n\ne0']])
    expect(key!.labels[0]).toBe('3,14')
    expect(key!.labels[8]).toBe('0,1')
    expect(key!.labels[4]).toBe('e0')
  })

  it('rotates clusters around rx, ry', () => {
    const keys = parseKle([[{ r: 15, rx: 5, ry: 2, x: 1 }, '0,0', '0,1'], ['1,0']])
    expect(keys.map((k) => [k.x, k.y, k.r, k.rx, k.ry])).toEqual([
      [6, 2, 15, 5, 2],
      [7, 2, 15, 5, 2],
      [5, 3, 15, 5, 2],
    ])
  })

  it('skips decals', () => {
    const def = {
      name: 't',
      vendorId: '0x1',
      productId: '0x2',
      matrix: { rows: 1, cols: 2 },
      layouts: { keymap: [[{ d: true }, 'logo', '0,0', '0,1']] },
    } as ViaDefinition
    expect(buildLayout(def).keys).toHaveLength(2)
  })
})

describe('the R87 Pro definition', () => {
  const def = validateDefinition(r87)

  it('has its keys and knob', () => {
    const layout = buildLayout(def)
    expect(layout.keys).toHaveLength(89)
    expect(layout.encoders).toEqual([0])
    const knob = layout.keys.find((k) => k.encoder === 0)!
    expect([knob.row, knob.col]).toEqual([3, 14])
    const bounds = layoutBounds(layout.keys)
    expect(bounds.w).toBeCloseTo(19.75)
  })

  it('has a lighting menu with conditions', () => {
    const items = menuItems(resolveMenus(def.menus))
    const effect = items.find((i) => i.content[0] === 'id_qmk_rgb_matrix_effect')!
    expect(effect.content.slice(1)).toEqual([3, 2])
    const color = items.find((i) => i.type === 'color')!
    expect(decodeValue(color, [10, 200])).toEqual([10, 200])
    expect(encodeValue(color, [10, 200])).toEqual([10, 200])
  })
})

describe('layout options', () => {
  const def = {
    name: 't',
    vendorId: '0x1',
    productId: '0x2',
    matrix: { rows: 1, cols: 4 },
    layouts: {
      labels: ['Split backspace', ['Bottom row', 'ANSI', 'Tsangan', 'WKL']],
      keymap: [
        ['0,0\n\n\n0,0', '0,1\n\n\n1,0'],
        [{ y: 1 }, '0,2\n\n\n0,1', { x: 2 }, '0,3\n\n\n1,2'],
      ],
    },
  } as ViaDefinition

  it('packs the last option into the lowest bits', () => {
    const options = layoutOptions(def)
    expect(options.map((o) => o.choices.length)).toEqual([2, 3])
    expect(packLayoutOptions([1, 2], options)).toBe(0b110)
    expect(unpackLayoutOptions(0b110, options)).toEqual([1, 2])
  })

  it('shows one choice per option, moved where the first choice is', () => {
    const layout = buildLayout(def)
    const shown = visibleKeys(layout, [1, 2])
    expect(shown.map((k) => k.col)).toEqual([2, 3])
    expect(shown.map((k) => [k.x, k.y])).toEqual([
      [0, 0],
      [1, 0],
    ])
  })
})

describe('showIf conditions', () => {
  const values: Record<string, number> = { id_a: 3, id_b: 0 }
  const lookup = (n: string) => values[n] ?? 0
  it.each([
    ['{id_a} != 0', true],
    ['{id_a} == 2 || {id_b} == 0', true],
    ['{id_a} > 1 && !({id_b} == 0)', false],
    ['{id_a} >= 3', true],
  ])('%s is %s', (text, expected) => {
    expect(evaluateCondition(text, lookup)).toBe(expected)
  })
  it('refuses code', () => {
    expect(() => evaluateCondition('alert(1)', lookup)).toThrow(/Unexpected/)
  })
})
