/**
 * QMK keycodes: names, keycap labels, parsing and the categories of the keycode picker. The table itself is generated
 * from the firmware's keycode spec (see scripts/gen_keycodes.py).
 */
import { KEYCODE_RANGES, KEYCODE_SPEC } from './spec.generated'
import type { KeycodeSpecEntry } from './types'

export type { KeycodeSpecEntry } from './types'
export { KEYCODES_VERSION, KEYCODES_VERSION_BCD } from './spec.generated'

// VIA reports the firmware keycode version as packed decimal MM.mm.pppp.
export function keycodesVersionString(v: number): string {
  return [(v >>> 24) & 0xff, (v >>> 16) & 0xff, v & 0xffff].map((n) => n.toString(16)).join('.')
}

function rangeStart(define: string): number {
  const range = KEYCODE_RANGES.find((r) => r.define === define)
  if (!range) throw new Error(`Unknown keycode range ${define}`)
  return range.start
}

export const QK = {
  BASIC_MAX: 0xff,
  MODS: rangeStart('QK_MODS'),
  MOD_TAP: rangeStart('QK_MOD_TAP'),
  LAYER_TAP: rangeStart('QK_LAYER_TAP'),
  LAYER_MOD: rangeStart('QK_LAYER_MOD'),
  TO: rangeStart('QK_TO'),
  MOMENTARY: rangeStart('QK_MOMENTARY'),
  DEF_LAYER: rangeStart('QK_DEF_LAYER'),
  TOGGLE_LAYER: rangeStart('QK_TOGGLE_LAYER'),
  ONE_SHOT_LAYER: rangeStart('QK_ONE_SHOT_LAYER'),
  ONE_SHOT_MOD: rangeStart('QK_ONE_SHOT_MOD'),
  LAYER_TAP_TOGGLE: rangeStart('QK_LAYER_TAP_TOGGLE'),
  PERSISTENT_DEF_LAYER: rangeStart('QK_PERSISTENT_DEF_LAYER'),
  TAP_DANCE: rangeStart('QK_TAP_DANCE'),
  MACRO: rangeStart('QK_MACRO'),
  KB: rangeStart('QK_KB'),
  USER: rangeStart('QK_USER'),
} as const

export const KC_NO = 0x0000
export const KC_TRNS = 0x0001

/** Modifier bits as used by MT(), OSM(), LM() and the mod wrappers. Bit 4 makes them right-hand modifiers. */
export const MOD = { CTRL: 0x01, SHIFT: 0x02, ALT: 0x04, GUI: 0x08, RIGHT: 0x10 } as const

const byCode = new Map<number, KeycodeSpecEntry>()
const byName = new Map<string, number>()
for (const entry of KEYCODE_SPEC) {
  byCode.set(entry.code, entry)
  byName.set(entry.key, entry.code)
  for (const alias of entry.aliases ?? []) byName.set(alias, entry.code)
}

export function specEntry(code: number): KeycodeSpecEntry | undefined {
  return byCode.get(code)
}

/** The shortest of a keycode's names, as keymaps usually spell it: KC_ESC rather than KC_ESCAPE. */
function shortName(entry: KeycodeSpecEntry): string {
  // Not the keymap placeholders _______ and XXXXXXX
  const names = [entry.key, ...(entry.aliases ?? [])].filter(
    (n) => /^[A-Z][A-Z0-9_]*[A-Z0-9]$/.test(n) && !/^X+$/.test(n),
  )
  return names.reduce((a, b) => (b.length < a.length ? b : a), entry.key)
}

/** Names the definition gives the keyboard's own keycodes (QK_KB_0 onwards). */
export interface CustomKeycode {
  name: string
  title?: string
  shortName?: string
}

export interface KeycodeContext {
  customKeycodes?: CustomKeycode[]
}

const MOD_NAMES: [number, string][] = [
  [MOD.CTRL, 'CTL'],
  [MOD.SHIFT, 'SFT'],
  [MOD.ALT, 'ALT'],
  [MOD.GUI, 'GUI'],
]

/** MOD_LCTL|MOD_LSFT style, for MT(), OSM() and LM(). */
export function modsToString(mods: number): string {
  const side = mods & MOD.RIGHT ? 'R' : 'L'
  const parts = MOD_NAMES.filter(([bit]) => mods & bit).map(([, name]) => `MOD_${side}${name}`)
  return parts.length ? parts.join('|') : '0'
}

const MOD_HUMAN: [number, string][] = [
  [MOD.CTRL, 'Ctrl'],
  [MOD.SHIFT, 'Shift'],
  [MOD.ALT, 'Alt'],
  [MOD.GUI, 'GUI'],
]

/** Ctrl+Shift, with an R prefix for right-hand modifiers. */
export function modsToHuman(mods: number): string {
  const right = mods & MOD.RIGHT ? 'R' : ''
  if ((mods & 0x0f) === 0x0f) return `${right}Hyper`
  if ((mods & 0x0f) === 0x07) return `${right}Meh`
  return MOD_HUMAN.filter(([bit]) => mods & bit)
    .map(([, name]) => right + name)
    .join('+')
}

const WRAPPER_NAMES: Record<number, string> = {
  [MOD.CTRL]: 'LCTL',
  [MOD.SHIFT]: 'LSFT',
  [MOD.ALT]: 'LALT',
  [MOD.GUI]: 'LGUI',
}

function basicName(code: number): string {
  const entry = byCode.get(code)
  return entry ? shortName(entry) : hex(code)
}

export function hex(code: number): string {
  return '0x' + code.toString(16).toUpperCase().padStart(4, '0')
}

/** The keycode as QMK source spells it: KC_A, LT(1, KC_ESC), MT(MOD_LCTL, KC_A), MO(2), ... */
export function keycodeToString(code: number, context: KeycodeContext = {}): string {
  if (code >= QK.KB && code < QK.USER) {
    const custom = context.customKeycodes?.[code - QK.KB]
    if (custom) return custom.name.replace(/\s+/g, '_')
  }
  const entry = byCode.get(code)
  if (entry) return shortName(entry)
  if (code >= QK.MODS && code < QK.MOD_TAP) {
    const mods = (code >> 8) & 0x1f
    let inner = basicName(code & 0xff)
    const side = mods & MOD.RIGHT ? 'R' : 'L'
    for (const [bit] of MOD_NAMES) {
      if (mods & bit) inner = `${(WRAPPER_NAMES[bit] ?? '').replace(/^L/, side)}(${inner})`
    }
    return inner
  }
  if (code >= QK.MOD_TAP && code < QK.LAYER_TAP)
    return `MT(${modsToString((code >> 8) & 0x1f)}, ${basicName(code & 0xff)})`
  if (code >= QK.LAYER_TAP && code < QK.LAYER_MOD)
    return `LT(${(code >> 8) & 0xf}, ${basicName(code & 0xff)})`
  if (code >= QK.LAYER_MOD && code < QK.TO)
    return `LM(${(code >> 5) & 0xf}, ${modsToString(code & 0x1f)})`
  const layerFn = layerFunction(code)
  if (layerFn) return `${layerFn.fn}(${layerFn.layer})`
  if (code >= QK.ONE_SHOT_MOD && code < QK.LAYER_TAP_TOGGLE)
    return `OSM(${modsToString(code & 0x1f)})`
  if (code >= QK.TAP_DANCE && code <= QK.TAP_DANCE + 0xff) return `TD(${code & 0xff})`
  if (code >= QK.MACRO && code < QK.MACRO + 0x80) return `MC_${code - QK.MACRO}`
  if (code >= QK.KB && code < QK.USER) return `QK_KB_${code - QK.KB}`
  if (code >= QK.USER && code < QK.USER + 0x40) return `QK_USER_${code - QK.USER}`
  return hex(code)
}

type LayerFn = 'TO' | 'MO' | 'DF' | 'TG' | 'OSL' | 'TT' | 'PDF'
const LAYER_FNS: [LayerFn, number][] = [
  ['TO', QK.TO],
  ['MO', QK.MOMENTARY],
  ['DF', QK.DEF_LAYER],
  ['TG', QK.TOGGLE_LAYER],
  ['OSL', QK.ONE_SHOT_LAYER],
  ['TT', QK.LAYER_TAP_TOGGLE],
  ['PDF', QK.PERSISTENT_DEF_LAYER],
]

export function layerFunction(code: number): { fn: LayerFn; layer: number } | null {
  for (const [fn, start] of LAYER_FNS)
    if (code >= start && code < start + 0x20) return { fn, layer: code - start }
  return null
}

export function layerKeycode(fn: LayerFn, layer: number): number {
  const start = LAYER_FNS.find(([f]) => f === fn)?.[1]
  if (start === undefined) throw new Error(`Unknown layer function ${fn}`)
  return start + (layer & 0x1f)
}

/** Tap and hold parts of LT() and MT() keycodes, for the hold action editor. */
export type HoldAction =
  { kind: 'none' } | { kind: 'layer'; layer: number } | { kind: 'mods'; mods: number }

export function splitTapHold(code: number): { tap: number; hold: HoldAction } {
  if (code >= QK.MOD_TAP && code < QK.LAYER_TAP)
    return { tap: code & 0xff, hold: { kind: 'mods', mods: (code >> 8) & 0x1f } }
  if (code >= QK.LAYER_TAP && code < QK.LAYER_MOD)
    return { tap: code & 0xff, hold: { kind: 'layer', layer: (code >> 8) & 0xf } }
  return { tap: code, hold: { kind: 'none' } }
}

/** Whether a keycode can be the tap part of LT() and MT(): only basic keycodes fit. */
export function isBasic(code: number): boolean {
  return code >= 0 && code <= QK.BASIC_MAX
}

export function joinTapHold(tap: number, hold: HoldAction): number {
  if (hold.kind === 'none') return tap
  if (!isBasic(tap))
    throw new Error('Only basic keycodes can be tapped on a key with a hold action')
  if (hold.kind === 'layer') return QK.LAYER_TAP | ((hold.layer & 0xf) << 8) | tap
  return QK.MOD_TAP | ((hold.mods & 0x1f) << 8) | tap
}

/** Short keycap legends, where the spec's labels are too long for a key. */
const SHORT: Record<string, string> = {
  KC_ENTER: 'Enter',
  KC_ESCAPE: 'Esc',
  KC_BACKSPACE: 'Bksp',
  KC_SPACE: 'Space',
  KC_CAPS_LOCK: 'Caps',
  KC_PRINT_SCREEN: 'PrtSc',
  KC_SCROLL_LOCK: 'ScrLk',
  KC_PAUSE: 'Pause',
  KC_INSERT: 'Ins',
  KC_DELETE: 'Del',
  KC_PAGE_UP: 'PgUp',
  KC_PAGE_DOWN: 'PgDn',
  KC_RIGHT: '→',
  KC_LEFT: '←',
  KC_DOWN: '↓',
  KC_UP: '↑',
  KC_NUM_LOCK: 'Num',
  KC_KP_ENTER: 'Enter',
  KC_APPLICATION: 'Menu',
  KC_LEFT_CTRL: 'Ctrl',
  KC_LEFT_SHIFT: 'Shift',
  KC_LEFT_ALT: 'Alt',
  KC_LEFT_GUI: 'GUI',
  KC_RIGHT_CTRL: 'RCtrl',
  KC_RIGHT_SHIFT: 'RShift',
  KC_RIGHT_ALT: 'RAlt',
  KC_RIGHT_GUI: 'RGUI',
  KC_AUDIO_MUTE: 'Mute',
  KC_AUDIO_VOL_UP: 'Vol +',
  KC_AUDIO_VOL_DOWN: 'Vol −',
  KC_MEDIA_NEXT_TRACK: 'Next',
  KC_MEDIA_PREV_TRACK: 'Prev',
  KC_MEDIA_PLAY_PAUSE: 'Play',
  KC_MEDIA_STOP: 'Stop',
  KC_CALCULATOR: 'Calc',
  KC_MY_COMPUTER: 'PC',
  KC_BRIGHTNESS_UP: 'Bri +',
  KC_BRIGHTNESS_DOWN: 'Bri −',
  KC_SYSTEM_SLEEP: 'Sleep',
  KC_SYSTEM_POWER: 'Power',
  KC_SYSTEM_WAKE: 'Wake',
  QK_MOUSE_WHEEL_UP: 'Wheel ↑',
  QK_MOUSE_WHEEL_DOWN: 'Wheel ↓',
  QK_MOUSE_WHEEL_LEFT: 'Wheel ←',
  QK_MOUSE_WHEEL_RIGHT: 'Wheel →',
  QK_MOUSE_CURSOR_UP: 'Ms ↑',
  QK_MOUSE_CURSOR_DOWN: 'Ms ↓',
  QK_MOUSE_CURSOR_LEFT: 'Ms ←',
  QK_MOUSE_CURSOR_RIGHT: 'Ms →',
  QK_OUTPUT_AUTO: 'Auto',
  QK_OUTPUT_NEXT: 'Out →',
  QK_OUTPUT_PREV: 'Out ←',
  QK_OUTPUT_NONE: 'No out',
  QK_OUTPUT_USB: 'USB',
  QK_OUTPUT_2P4GHZ: '2.4 GHz',
  QK_OUTPUT_BLUETOOTH: 'BT',
  QK_BLUETOOTH_PROFILE_NEXT: 'BT →',
  QK_BLUETOOTH_PROFILE_PREV: 'BT ←',
  QK_BLUETOOTH_UNPAIR: 'Unpair',
  QK_BLUETOOTH_PROFILE1: 'BT 1',
  QK_BLUETOOTH_PROFILE2: 'BT 2',
  QK_BLUETOOTH_PROFILE3: 'BT 3',
  QK_BLUETOOTH_PROFILE4: 'BT 4',
  QK_BLUETOOTH_PROFILE5: 'BT 5',
  QK_BOOTLOADER: 'Boot',
  QK_REBOOT: 'Reboot',
  QK_CLEAR_EEPROM: 'EE clr',
  QK_GRAVE_ESCAPE: 'Esc `',
  QK_CAPS_WORD_TOGGLE: 'CapsWd',
  QK_MAGIC_TOGGLE_NKRO: 'NKRO',
  QK_MAGIC_TOGGLE_GUI: 'GUI lock',
  QK_LEADER: 'Leader',
  QK_REPEAT_KEY: 'Repeat',
}

/** What a keycap shows. `sub` is a smaller second line; `custom` marks keys that do more than send a key. */
export interface KeyLegend {
  label: string
  sub?: string
  custom: boolean
}

function shortLabel(code: number): string {
  const entry = byCode.get(code)
  if (!entry) return hex(code)
  const short = SHORT[entry.key]
  if (short) return short
  if (entry.label && entry.label !== 'None' && entry.label.length <= 8) return entry.label
  return shortName(entry).replace(/^(KC|QK|RM|UG|BL|LM|OU|BT|MS)_/, '')
}

const LAYER_SUB: Record<LayerFn, string> = {
  MO: 'hold',
  TG: 'toggle',
  TO: 'switch to',
  DF: 'default',
  PDF: 'set default',
  OSL: 'one shot',
  TT: 'tap toggle',
}

export function keyLegend(code: number, context: KeycodeContext = {}): KeyLegend {
  if (code === KC_NO) return { label: '', custom: false }
  if (code === KC_TRNS) return { label: '▽', custom: false }
  if (isBasic(code)) return { label: shortLabel(code), custom: false }
  if (code >= QK.MODS && code < QK.MOD_TAP)
    return { label: shortLabel(code & 0xff), sub: modsToHuman((code >> 8) & 0x1f), custom: true }
  if (code >= QK.MOD_TAP && code < QK.LAYER_TAP)
    return {
      label: shortLabel(code & 0xff),
      sub: `hold ${modsToHuman((code >> 8) & 0x1f)}`,
      custom: true,
    }
  if (code >= QK.LAYER_TAP && code < QK.LAYER_MOD)
    return { label: shortLabel(code & 0xff), sub: `hold layer ${(code >> 8) & 0xf}`, custom: true }
  if (code >= QK.LAYER_MOD && code < QK.TO)
    return {
      label: `Layer ${(code >> 5) & 0xf}`,
      sub: `+ ${modsToHuman(code & 0x1f)}`,
      custom: true,
    }
  const layerFn = layerFunction(code)
  if (layerFn) return { label: `Layer ${layerFn.layer}`, sub: LAYER_SUB[layerFn.fn], custom: true }
  if (code >= QK.ONE_SHOT_MOD && code < QK.LAYER_TAP_TOGGLE)
    return { label: modsToHuman(code & 0x1f), sub: 'one shot', custom: true }
  if (code >= QK.TAP_DANCE && code <= QK.TAP_DANCE + 0xff)
    return { label: `TD ${code & 0xff}`, sub: 'tap dance', custom: true }
  if (code >= QK.MACRO && code < QK.MACRO + 0x80)
    return { label: `M${code - QK.MACRO}`, sub: 'macro', custom: true }
  if (code >= QK.KB && code < QK.USER) {
    const custom = context.customKeycodes?.[code - QK.KB]
    if (custom) return { label: custom.shortName ?? custom.name, sub: 'keyboard', custom: true }
  }
  const entry = byCode.get(code)
  return { label: shortLabel(code), sub: entry ? groupSub(entry.group) : undefined, custom: true }
}

function groupSub(group: string): string | undefined {
  switch (group) {
    case 'media':
    case 'system':
      return 'media'
    case 'mouse':
      return 'mouse'
    case 'connection':
      return 'connection'
    case 'rgb_matrix':
    case 'underglow':
    case 'backlight':
    case 'led_matrix':
    case 'rgb':
      return 'lighting'
    case 'kb':
    case 'user':
      return 'custom'
    default:
      return undefined
  }
}

/** A longer description, for tooltips and the selected-key panel. */
export function keycodeTitle(code: number, context: KeycodeContext = {}): string {
  if (code >= QK.KB && code < QK.USER) {
    const custom = context.customKeycodes?.[code - QK.KB]
    if (custom) return custom.title ?? custom.name
  }
  const entry = byCode.get(code)
  if (entry?.label && entry.label !== 'None') return entry.label
  const legend = keyLegend(code, context)
  return legend.sub ? `${legend.label} (${legend.sub})` : legend.label
}

export class KeycodeParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'KeycodeParseError'
  }
}

const WRAPPERS: Record<string, number> = {
  LCTL: MOD.CTRL,
  C: MOD.CTRL,
  LSFT: MOD.SHIFT,
  S: MOD.SHIFT,
  LALT: MOD.ALT,
  A: MOD.ALT,
  LOPT: MOD.ALT,
  LGUI: MOD.GUI,
  G: MOD.GUI,
  LCMD: MOD.GUI,
  LWIN: MOD.GUI,
  RCTL: MOD.RIGHT | MOD.CTRL,
  RSFT: MOD.RIGHT | MOD.SHIFT,
  RALT: MOD.RIGHT | MOD.ALT,
  ROPT: MOD.RIGHT | MOD.ALT,
  ALGR: MOD.RIGHT | MOD.ALT,
  RGUI: MOD.RIGHT | MOD.GUI,
  RCMD: MOD.RIGHT | MOD.GUI,
  RWIN: MOD.RIGHT | MOD.GUI,
  HYPR: 0x0f,
  MEH: 0x07,
  LCS: MOD.CTRL | MOD.SHIFT,
  LCA: MOD.CTRL | MOD.ALT,
  LCG: MOD.CTRL | MOD.GUI,
  LSA: MOD.SHIFT | MOD.ALT,
  LSG: MOD.SHIFT | MOD.GUI,
  LAG: MOD.ALT | MOD.GUI,
  LCSG: MOD.CTRL | MOD.SHIFT | MOD.GUI,
  LCAG: MOD.CTRL | MOD.ALT | MOD.GUI,
  LSAG: MOD.SHIFT | MOD.ALT | MOD.GUI,
}

function parseMods(text: string): number {
  let mods = 0
  for (const part of text.split('|').map((p) => p.trim())) {
    const m = /^MOD_([LR])(CTL|CTRL|SFT|SHIFT|ALT|OPT|GUI|CMD|WIN)$/.exec(part)
    if (m) {
      if (m[1] === 'R') mods |= MOD.RIGHT
      const kind = m[2] ?? ''
      mods |=
        kind.startsWith('C') && kind !== 'CMD'
          ? MOD.CTRL
          : kind.startsWith('S')
            ? MOD.SHIFT
            : kind === 'ALT' || kind === 'OPT'
              ? MOD.ALT
              : MOD.GUI
    } else if (part === 'MOD_HYPR') mods |= 0x0f
    else if (part === 'MOD_MEH') mods |= 0x07
    else if (/^(0x[0-9A-F]+|\d+)$/.test(part)) mods |= Number(part)
    else throw new KeycodeParseError(`Unknown modifier ${part}`)
  }
  return mods & 0x1f
}

function parseLayer(text: string): number {
  if (!/^\d+$/.test(text.trim())) throw new KeycodeParseError(`Layer must be a number, not ${text}`)
  const layer = Number(text)
  if (layer > 31) throw new KeycodeParseError('Layers go up to 31')
  return layer
}

/** Splits "a, f(b, c)" at top-level commas. */
function splitArgs(text: string): string[] {
  const args: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '(') depth++
    else if (ch === ')') depth--
    else if (ch === ',' && depth === 0) {
      args.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  args.push(text.slice(start).trim())
  return args
}

function requireBasic(code: number, what: string): number {
  if (!isBasic(code)) throw new KeycodeParseError(`${what} takes a basic keycode`)
  return code
}

/** Parses a keycode as QMK source spells it (or as a number), the inverse of keycodeToString(). */
export function parseKeycode(input: string, context: KeycodeContext = {}): number {
  const text = input.trim().toUpperCase()
  if (!text) throw new KeycodeParseError('Enter a keycode')
  if (/^0X[0-9A-F]{1,4}$/.test(text)) return parseInt(text.slice(2), 16)
  if (/^\d+$/.test(text)) {
    const n = Number(text)
    if (n > 0xffff) throw new KeycodeParseError('Keycodes go up to 0xFFFF')
    return n
  }
  const named = byName.get(text)
  if (named !== undefined) return named
  const custom = context.customKeycodes?.findIndex(
    (c) => c?.name.replace(/\s+/g, '_').toUpperCase() === text,
  )
  if (custom !== undefined && custom >= 0) return QK.KB + custom
  const mc = /^MC_?(\d+)$/.exec(text)
  if (mc) return QK.MACRO + Number(mc[1])

  const call = /^([A-Z_0-9]+)\s*\((.*)\)$/.exec(text)
  if (!call) throw new KeycodeParseError(`Unknown keycode ${input.trim()}`)
  const fn = call[1] ?? ''
  const args = splitArgs(call[2] ?? '')
  const arity = (n: number) => {
    if (args.length !== n)
      throw new KeycodeParseError(`${fn}() takes ${n} argument${n === 1 ? '' : 's'}`)
  }
  const layerFn = LAYER_FNS.find(([f]) => f === fn)
  if (layerFn) {
    arity(1)
    return layerFn[1] + parseLayer(args[0] ?? '')
  }
  switch (fn) {
    case 'LT':
      arity(2)
      return joinTapHold(requireBasic(parseKeycode(args[1] ?? '', context), 'LT()'), {
        kind: 'layer',
        layer: Math.min(parseLayer(args[0] ?? ''), 15),
      })
    case 'MT':
      arity(2)
      return joinTapHold(requireBasic(parseKeycode(args[1] ?? '', context), 'MT()'), {
        kind: 'mods',
        mods: parseMods(args[0] ?? ''),
      })
    case 'LM':
      arity(2)
      return (
        QK.LAYER_MOD |
        ((Math.min(parseLayer(args[0] ?? ''), 15) & 0xf) << 5) |
        parseMods(args[1] ?? '')
      )
    case 'OSM':
      arity(1)
      return QK.ONE_SHOT_MOD | parseMods(args[0] ?? '')
    case 'TD': {
      arity(1)
      const n = Number(args[0])
      if (!Number.isInteger(n) || n < 0 || n > 255)
        throw new KeycodeParseError('TD() takes 0 to 255')
      return QK.TAP_DANCE + n
    }
  }
  const tap = /^(.+)_T$/.exec(fn)
  if (tap && WRAPPERS[tap[1] ?? ''] !== undefined) {
    arity(1)
    return joinTapHold(requireBasic(parseKeycode(args[0] ?? '', context), `${fn}()`), {
      kind: 'mods',
      mods: WRAPPERS[tap[1] ?? ''] ?? 0,
    })
  }
  const wrapper = WRAPPERS[fn]
  if (wrapper !== undefined) {
    arity(1)
    const inner = parseKeycode(args[0] ?? '', context)
    if (inner > 0x1fff) throw new KeycodeParseError(`${fn}() takes a basic keycode`)
    const innerMods = (inner >> 8) & 0x1f
    if (innerMods && (innerMods & MOD.RIGHT) !== (wrapper & MOD.RIGHT))
      throw new KeycodeParseError('Left and right modifiers can’t be mixed')
    // QK_MODS is the range start. Its 0x0100 bit would add Ctrl.
    return inner | (wrapper << 8)
  }
  throw new KeycodeParseError(`Unknown function ${fn}()`)
}

export interface PickerKeycode {
  code: number
  /** Shown on the button. */
  label: string
  /** What it does, for tooltips and search. */
  title: string
}

export interface PickerCategory {
  id: string
  name: string
  keycodes: PickerKeycode[]
}

function pick(code: number, context: KeycodeContext, label?: string): PickerKeycode {
  return {
    code,
    label: label ?? keyLegend(code, context).label,
    title: keycodeTitle(code, context),
  }
}

function group(name: string): number[] {
  return KEYCODE_SPEC.filter((k) => k.group === name).map((k) => k.code)
}

export interface PickerOptions extends KeycodeContext {
  layerCount: number
  macroCount: number
  /** The definition asks for QMK's lighting keycodes ("qmk_lighting"). */
  lighting: boolean
}

export function pickerCategories(options: PickerOptions): PickerCategory[] {
  const ctx: KeycodeContext = options
  const basic = group('basic').filter((c) => c !== 0x0001)
  const cats: PickerCategory[] = [
    {
      id: 'basic',
      name: 'Basic',
      keycodes: [
        pick(KC_NO, ctx, 'None'),
        pick(KC_TRNS, ctx, '▽ Transparent'),
        ...basic.map((c) => pick(c, ctx)),
      ],
    },
    {
      id: 'modifiers',
      name: 'Modifiers',
      keycodes: [
        ...group('modifiers').map((c) => pick(c, ctx)),
        ...[MOD.CTRL, MOD.SHIFT, MOD.ALT, MOD.GUI, 0x07, 0x0f].map((m) =>
          pick(QK.ONE_SHOT_MOD | m, ctx, `OS ${modsToHuman(m)}`),
        ),
        ...[0x0f, 0x07].map((m) => pick(m << 8, ctx, modsToHuman(m))),
        ...[
          'QK_CAPS_WORD_TOGGLE',
          'QK_GRAVE_ESCAPE',
          'QK_REPEAT_KEY',
          'QK_ALT_REPEAT_KEY',
          'QK_LEADER',
        ]
          .map((n) => byName.get(n))
          .filter((c): c is number => c !== undefined)
          .map((c) => pick(c, ctx)),
        ...group('quantum')
          .filter((c) => /SPACE_CADET/.test(byCode.get(c)?.key ?? ''))
          .map((c) => pick(c, ctx)),
      ],
    },
    {
      id: 'layers',
      name: 'Layers',
      keycodes: (['MO', 'TG', 'TO', 'TT', 'OSL', 'DF', 'PDF'] as LayerFn[]).flatMap((fn) =>
        Array.from({ length: options.layerCount }, (_, layer) => {
          const code = layerKeycode(fn, layer)
          return { code, label: `${fn} ${layer}`, title: `${LAYER_SUB[fn]} layer ${layer}` }
        }),
      ),
    },
    {
      id: 'media',
      name: 'Media',
      keycodes: [...group('media'), ...group('system'), ...group('mouse')].map((c) => pick(c, ctx)),
    },
    {
      id: 'connection',
      name: 'Connection',
      keycodes: group('connection').map((c) => pick(c, ctx)),
    },
  ]
  if (options.lighting) {
    cats.push({
      id: 'lighting',
      name: 'Lighting',
      keycodes: [
        ...group('rgb_matrix'),
        ...group('underglow'),
        ...group('led_matrix'),
        ...group('backlight'),
      ].map((c) => pick(c, ctx)),
    })
  }
  if (options.macroCount > 0) {
    cats.push({
      id: 'macros',
      name: 'Macros',
      keycodes: Array.from({ length: Math.min(options.macroCount, 128) }, (_, i) => ({
        code: QK.MACRO + i,
        label: `Macro ${i}`,
        title: `MC_${i}`,
      })),
    })
  }
  if (options.customKeycodes?.length) {
    cats.push({
      id: 'custom',
      name: 'Keyboard',
      keycodes: options.customKeycodes.flatMap((c, i) => ({
        code: QK.KB + i,
        label: c.name,
        title: c.title ?? c.name,
      })),
    })
  }
  cats.push({
    id: 'special',
    name: 'Special',
    keycodes: [...group('quantum'), ...group('magic')]
      .filter(
        (c) => !/SPACE_CADET|CAPS_WORD|GRAVE_ESC|REPEAT_KEY|LEADER/.test(byCode.get(c)?.key ?? ''),
      )
      .map((c) => pick(c, ctx)),
  })
  return cats
}

/** Picker keycodes matching a search, across all categories. */
export function searchKeycodes(categories: PickerCategory[], query: string): PickerKeycode[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const seen = new Set<number>()
  const out: PickerKeycode[] = []
  for (const cat of categories) {
    for (const k of cat.keycodes) {
      if (seen.has(k.code)) continue
      const names = [
        k.label,
        k.title,
        keycodeToString(k.code),
        ...(byCode.get(k.code)?.aliases ?? []),
      ]
      if (names.some((n) => n.toLowerCase().includes(q))) {
        seen.add(k.code)
        out.push(k)
      }
    }
  }
  return out
}
