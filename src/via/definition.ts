/**
 * VIA keyboard definitions (the v3 JSON format): validation, the physical layout and layout options.
 */
import type { CustomKeycode } from '@/keycodes'
import { keyCorners, parseKle, type KleKey } from './kle'
import type { MenuSection } from './menus'

export type LayoutLabel = string | string[]

export interface KeyboardDefinition {
  name: string
  vendorId: string
  productId: string
  matrix: { rows: number; cols: number }
  layouts: { labels?: LayoutLabel[] }
  /** Extra keycode sets, such as "qmk_lighting". */
  keycodes?: string[]
  customKeycodes?: CustomKeycode[]
}

export interface ViaDefinition extends KeyboardDefinition {
  layouts: { keymap: unknown[]; labels?: LayoutLabel[] }
  /** v3 menus: built-in names such as "qmk_rgb_matrix", or sections of their own. */
  menus?: (string | MenuSection)[]
}

export class DefinitionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DefinitionError'
  }
}

function parseHexId(value: unknown, what: string): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  if (!Number.isInteger(n) || n < 0 || n > 0xffff)
    throw new DefinitionError(`The definition’s ${what} is not a USB ID`)
  return n
}

export function vendorProductId(def: Pick<ViaDefinition, 'vendorId' | 'productId'>): number {
  return (
    ((parseHexId(def.vendorId, 'vendorId') << 16) | parseHexId(def.productId, 'productId')) >>> 0
  )
}

/** Checks that a parsed JSON file is a VIA v3 definition we can use. */
export function validateDefinition(json: unknown): ViaDefinition {
  if (!json || typeof json !== 'object')
    throw new DefinitionError('The file is not a VIA definition')
  const def = json as Partial<ViaDefinition> & { lighting?: unknown }
  if (typeof def.name !== 'string') throw new DefinitionError('The definition has no name')
  parseHexId(def.vendorId, 'vendorId')
  parseHexId(def.productId, 'productId')
  const rows = def.matrix?.rows
  const cols = def.matrix?.cols
  if (
    !Number.isInteger(rows) ||
    !Number.isInteger(cols) ||
    !rows ||
    !cols ||
    rows > 32 ||
    cols > 32
  )
    throw new DefinitionError('The definition’s matrix size is missing or out of range')
  if (!Array.isArray(def.layouts?.keymap))
    throw new DefinitionError('The definition has no layouts.keymap')
  if (def.lighting !== undefined && def.menus === undefined)
    throw new DefinitionError(
      'This is a VIA v2 definition; use the v3 format (with "menus" instead of "lighting")',
    )
  if (def.menus !== undefined && !Array.isArray(def.menus))
    throw new DefinitionError('"menus" must be a list')
  if (def.customKeycodes !== undefined && !Array.isArray(def.customKeycodes))
    throw new DefinitionError('"customKeycodes" must be a list')
  // Parse the layout now, so problems show when the file is loaded
  buildLayout(def as ViaDefinition)
  return def as ViaDefinition
}

export interface LayoutKey {
  id: string
  x: number
  y: number
  w: number
  h: number
  r: number
  rx: number
  ry: number
  row: number
  col: number
  /** The encoder this key's knob turns; the key itself is the knob's press. */
  encoder?: number
  /** Only shown when layout option `group` is set to `choice`. */
  option?: { group: number; choice: number }
}

export interface Layout {
  keys: LayoutKey[]
  /** Encoders in the layout, in index order. */
  encoders: number[]
}

function parsePair(text: string | undefined): [number, number] | null {
  const m = text ? /^\s*(\d+)\s*,\s*(\d+)\s*$/.exec(text) : null
  return m ? [Number(m[1]), Number(m[2])] : null
}

function encoderIndex(key: KleKey): number | undefined {
  const centre = key.labels[4]
  const m =
    /^e(\d+)$/.exec(centre ?? '') ?? key.labels.map((l) => /^e(\d+)$/.exec(l ?? '')).find(Boolean)
  return m ? Number(m[1]) : undefined
}

export function buildLayout(def: ViaDefinition): Layout {
  const kle = parseKle(def.layouts.keymap)
  const keys: LayoutKey[] = []
  for (const [i, k] of kle.entries()) {
    if (k.decal) continue
    const pos = parsePair(k.labels[0])
    if (!pos) continue
    const [row, col] = pos
    if (row >= def.matrix.rows || col >= def.matrix.cols)
      throw new DefinitionError(
        `Key ${row},${col} is outside the ${def.matrix.rows}×${def.matrix.cols} matrix`,
      )
    const option = parsePair(k.labels[8])
    const encoder = encoderIndex(k)
    keys.push({
      id: `k${i}`,
      x: k.x,
      y: k.y,
      w: k.w,
      h: k.h,
      r: k.r,
      rx: k.rx,
      ry: k.ry,
      row,
      col,
      ...(encoder !== undefined ? { encoder } : {}),
      ...(option ? { option: { group: option[0], choice: option[1] } } : {}),
    })
  }
  alignOptionChoices(keys)
  const encoders = [
    ...new Set(keys.flatMap((k) => (k.encoder !== undefined ? [k.encoder] : []))),
  ].sort((a, b) => a - b)
  return { keys, encoders }
}

/**
 * Definitions place the keys of each layout option's choices apart; like VIA, move every choice's keys so they
 * start where the first choice's keys do.
 */
function alignOptionChoices(keys: LayoutKey[]): void {
  const origin = new Map<string, { x: number; y: number }>()
  for (const k of keys) {
    if (!k.option) continue
    const id = `${k.option.group},${k.option.choice}`
    const o = origin.get(id) ?? { x: Infinity, y: Infinity }
    o.x = Math.min(o.x, k.x)
    o.y = Math.min(o.y, k.y)
    origin.set(id, o)
  }
  for (const k of keys) {
    if (!k.option || k.option.choice === 0) continue
    const base = origin.get(`${k.option.group},0`)
    const own = origin.get(`${k.option.group},${k.option.choice}`)
    if (!base || !own) continue
    const dx = base.x - own.x
    const dy = base.y - own.y
    k.x += dx
    k.y += dy
    k.rx += dx
    k.ry += dy
  }
}

export function visibleKeys(layout: Layout, options: number[]): LayoutKey[] {
  return layout.keys.filter((k) => !k.option || (options[k.option.group] ?? 0) === k.option.choice)
}

export function layoutBounds(keys: LayoutKey[]): { x: number; y: number; w: number; h: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const k of keys) {
    for (const [x, y] of keyCorners(k)) {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }
  if (!keys.length) return { x: 0, y: 0, w: 0, h: 0 }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

export interface LayoutOption {
  name: string
  choices: string[]
}

export function layoutOptions(def: KeyboardDefinition): LayoutOption[] {
  return (def.layouts.labels ?? []).map((label) =>
    typeof label === 'string'
      ? { name: label, choices: ['Off', 'On'] }
      : { name: label[0] ?? '', choices: label.slice(1) },
  )
}

function optionBits(option: LayoutOption): number {
  return Math.max(1, Math.ceil(Math.log2(Math.max(2, option.choices.length))))
}

/** VIA packs layout options with the last one in the lowest bits. */
export function unpackLayoutOptions(value: number, options: LayoutOption[]): number[] {
  const out: number[] = Array.from({ length: options.length }, () => 0)
  let v = value >>> 0
  for (let i = options.length - 1; i >= 0; i--) {
    const bits = optionBits(options[i]!)
    out[i] = v & ((1 << bits) - 1)
    v >>>= bits
  }
  return out
}

export function packLayoutOptions(selected: number[], options: LayoutOption[]): number {
  let v = 0
  options.forEach((option, i) => {
    const bits = optionBits(option)
    v = (v << bits) | ((selected[i] ?? 0) & ((1 << bits) - 1))
  })
  return v >>> 0
}
