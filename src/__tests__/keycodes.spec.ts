import { describe, expect, it } from 'vitest'

import {
  KEYCODES_VERSION,
  KEYCODES_VERSION_BCD,
  QK,
  keycodesVersionString,
  joinTapHold,
  keyLegend,
  keycodeToString,
  parseKeycode,
  pickerCategories,
  searchKeycodes,
  splitTapHold,
} from '@/keycodes'

describe('VIA keycode versions', () => {
  it('decodes each packed decimal field', () => {
    expect(keycodesVersionString(0x00000010)).toBe('0.0.10')
    expect(keycodesVersionString(0x12340567)).toBe('12.34.567')
    expect(keycodesVersionString(KEYCODES_VERSION_BCD)).toBe(KEYCODES_VERSION)
  })
})

describe('keycodeToString / parseKeycode', () => {
  const cases: [number, string][] = [
    [0x0000, 'KC_NO'],
    [0x0001, 'KC_TRNS'],
    [0x0004, 'KC_A'],
    [0x0029, 'KC_ESC'],
    [0x4129, 'LT(1, KC_ESC)'],
    [0x2104, 'MT(MOD_LCTL, KC_A)'],
    [0x3304, 'MT(MOD_RCTL|MOD_RSFT, KC_A)'],
    [0x0204, 'LSFT(KC_A)'],
    [0x0304, 'LSFT(LCTL(KC_A))'],
    [0x0807, 'LGUI(KC_D)'],
    [0x0a07, 'LGUI(LSFT(KC_D))'],
    [0x1404, 'RALT(KC_A)'],
    [0x5222, 'MO(2)'],
    [0x5261, 'TG(1)'],
    [0x5200, 'TO(0)'],
    [0x52e1, 'PDF(1)'],
    [0x52a2, 'OSM(MOD_LSFT)'],
    [0x5022, 'LM(1, MOD_LSFT)'],
    [0x5703, 'TD(3)'],
    [0x7702, 'MC_2'],
    [0x7c00, 'QK_BOOT'],
    [0x7793, 'BT_PRF1'],
    [0x7842, 'RM_TOGG'],
    [0x784f, 'RM_SLT1'],
    [0x7850, 'RM_SLT2'],
    [0x7851, 'RM_SLT3'],
    [0x7852, 'RM_EDIT'],
    [0x7853, 'RM_CLR'],
  ]

  it.each(cases)('round-trips %i as %s', (code, name) => {
    expect(keycodeToString(code)).toBe(name)
    expect(parseKeycode(name)).toBe(code)
  })

  it('names custom keycodes from the definition', () => {
    const ctx = { customKeycodes: [{ name: '2.4G' }, { name: 'Bat?', shortName: 'Bat' }] }
    expect(keycodeToString(QK.KB + 1, ctx)).toBe('Bat?')
    expect(parseKeycode('bat?', ctx)).toBe(QK.KB + 1)
    expect(keyLegend(QK.KB + 1, ctx).label).toBe('Bat')
  })

  it('parses aliases, numbers and shorthands', () => {
    expect(parseKeycode('kc_escape')).toBe(0x29)
    expect(parseKeycode('0x7C00')).toBe(0x7c00)
    expect(parseKeycode('LCTL_T(KC_A)')).toBe(0x2104)
    expect(parseKeycode('C(KC_C)')).toBe(0x0106)
    expect(parseKeycode('HYPR(KC_NO)')).toBe(0x0f00)
  })

  it('rejects what QMK can’t encode', () => {
    expect(() => parseKeycode('LT(1, MO(2))')).toThrow(/basic/)
    expect(() => parseKeycode('NOPE')).toThrow(/Unknown/)
    expect(() => parseKeycode('MO(40)')).toThrow(/31/)
    expect(() => parseKeycode('LCTL(RSFT(KC_A))')).toThrow(/mixed/)
  })
})

describe('tap and hold', () => {
  it('splits and joins layer-tap and mod-tap keys', () => {
    expect(splitTapHold(0x4129)).toEqual({ tap: 0x29, hold: { kind: 'layer', layer: 1 } })
    expect(splitTapHold(0x2104)).toEqual({ tap: 0x04, hold: { kind: 'mods', mods: 1 } })
    expect(splitTapHold(0x5222)).toEqual({ tap: 0x5222, hold: { kind: 'none' } })
    expect(joinTapHold(0x29, { kind: 'layer', layer: 1 })).toBe(0x4129)
    expect(joinTapHold(0x04, { kind: 'mods', mods: 1 })).toBe(0x2104)
    expect(joinTapHold(0x5222, { kind: 'none' })).toBe(0x5222)
    expect(() => joinTapHold(0x5222, { kind: 'layer', layer: 1 })).toThrow(/basic/)
  })
})

describe('legends', () => {
  it('marks keys that do more than send a key', () => {
    expect(keyLegend(0x29)).toEqual({ label: 'Esc', custom: false })
    expect(keyLegend(0x4129)).toEqual({ label: 'Esc', sub: 'hold layer 1', custom: true })
    expect(keyLegend(0x5221)).toEqual({ label: 'Layer 1', sub: 'hold', custom: true })
    expect(keyLegend(0x0001).label).toBe('▽')
  })
})

describe('picker', () => {
  it('finds the slot controls in Lighting by alias and description', () => {
    const cats = pickerCategories({ layerCount: 1, macroCount: 0, lighting: true })
    const lighting = cats.filter((c) => c.id === 'lighting')
    expect(searchKeycodes(lighting, 'rm_slt').map((k) => k.code)).toEqual([0x784f, 0x7850, 0x7851])
    expect(searchKeycodes(lighting, 'save slot').map((k) => k.code)).toEqual([0x7852])
    expect(searchKeycodes(lighting, 'clear slot').map((k) => k.code)).toEqual([0x7853])
  })

  it('offers layer keys for each layer, and finds keycodes by name', () => {
    const cats = pickerCategories({ layerCount: 3, macroCount: 2, lighting: true })
    const layers = cats.find((c) => c.id === 'layers')!
    expect(layers.keycodes.filter((k) => k.label.startsWith('MO '))).toHaveLength(3)
    expect(cats.find((c) => c.id === 'macros')?.keycodes).toHaveLength(2)
    expect(searchKeycodes(cats, 'bt_prf2').map((k) => k.code)).toEqual([0x7794])
  })
})
