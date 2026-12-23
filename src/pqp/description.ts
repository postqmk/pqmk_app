import { QK, type CustomKeycode } from '@/keycodes'
import type { Layout, LayoutKey, KeyboardDefinition } from '@/via/definition'
import type { Setting } from './settings'

export interface Subsystem {
  id: number
  name: string
  version: [number, number]
  commands?: { id: number; name: string; consent: string }[]
  blobs?: { id: number; format: string; read: boolean; write: boolean; consent: string }[]
  settings?: Setting[]
  groups?: { label: string; settings: number[] }[]
}

interface Position {
  matrix: [number, number]
  x: number
  y: number
  w?: number
  h?: number
  r?: number
  rx?: number
  ry?: number
}

export interface Description {
  keyboard: { name: string; path: string; bootloader?: string }
  subsystems: Subsystem[]
  confirm: [number, number][]
  confirm_legends?: string[]
  matrix: { rows: number; cols: number }
  keymap: {
    layers: number
    macros: number
    macro_bytes: number
    version: string
    custom?: { value: number; symbol: string; label: string }[]
  }
  layouts: Record<string, Position[]>
  layout_options?: string[]
  encoders: number
  encoder_positions?: { x?: number; y?: number; press?: [number, number] }[]
}

export function physicalLayout(doc: Description): Layout {
  const { rows, cols } = doc.matrix
  // Early R87 descriptions associated the knob with Enter and put its
  // actual press on top of Pause. Only correct that exact geometry.
  const knob = doc.encoder_positions?.[0]
  const legacy =
    doc.keyboard.path === 'royal_kludge/r87pro_tri_mode' &&
    knob?.press?.join() === '3,13' &&
    knob.x === 16 &&
    knob.y === 3.25 &&
    doc.layouts.LAYOUT?.some((k) => k.matrix.join() === '3,14' && k.x === 17.25 && k.y === 0)
  const encoders = legacy ? [{ press: [3, 14], x: 18.75, y: 0 }] : doc.encoder_positions
  const keys: LayoutKey[] = []
  const names = doc.layout_options ?? Object.keys(doc.layouts).slice(0, 1)
  if (
    ![rows, cols, doc.keymap.layers].every((n) => Number.isInteger(n) && n >= 1 && n <= 255) ||
    !Number.isInteger(doc.encoders) ||
    doc.encoders < 0 ||
    doc.encoders > 255 ||
    !names.length ||
    names.length > 256
  )
    throw Error('Invalid PQP geometry')
  for (const [choice, name] of names.entries()) {
    const positions = doc.layouts[name]
    if (!Array.isArray(positions) || !positions.length) throw Error('Missing PQP layout')
    for (const {
      matrix: [row, col],
      x,
      y,
      w = 1,
      h = 1,
      r = 0,
      rx = 0,
      ry = 0,
    } of positions) {
      if (
        !Number.isInteger(row) ||
        !Number.isInteger(col) ||
        row < 0 ||
        col < 0 ||
        row >= rows ||
        col >= cols ||
        ![x, y, w, h, r, rx, ry].every(Number.isFinite) ||
        w <= 0 ||
        h <= 0
      )
        throw Error('Invalid PQP key position')
      const encoder = encoders?.findIndex((e) => e.press?.[0] === row && e.press[1] === col) ?? -1
      const position = encoders?.[encoder]
      keys.push({
        id: 'k' + keys.length,
        row,
        col,
        x: position?.x ?? x,
        y: position?.y ?? y,
        w,
        h,
        r,
        rx,
        ry,
        ...(encoder >= 0 && encoder < doc.encoders ? { encoder } : {}),
        ...(names.length > 1 ? { option: { group: 0, choice } } : {}),
      })
    }
  }
  return { keys, encoders: Array.from({ length: doc.encoders }, (_, i) => i) }
}

// Only the fields shared with the layout editor. PQP supplies coordinates directly, without KLE.
export function editorDefinition(doc: Description, target: HIDDevice): KeyboardDefinition {
  const customKeycodes: CustomKeycode[] = []
  for (const key of doc.keymap.custom ?? []) {
    if (Number.isInteger(key.value) && key.value >= QK.KB && key.value < QK.USER)
      customKeycodes[key.value - QK.KB] = { name: key.symbol, title: key.label }
  }
  const labels = doc.layout_options?.map((name) => name.replace(/^LAYOUT_/, '').toUpperCase())
  return {
    name: doc.keyboard.name,
    matrix: doc.matrix,
    vendorId: String(target.vendorId),
    productId: String(target.productId),
    customKeycodes,
    keycodes: doc.subsystems.some((s) => s.id === 3) ? ['qmk_lighting'] : [],
    layouts: { labels: labels?.length ? [['Layout', ...labels]] : [] },
  }
}

export interface MapState {
  keymap: number[][][]
  encoders: [number, number][][]
  options: number[]
}

export function decodeMap(doc: Description, bytes: Uint8Array): MapState {
  const { rows, cols } = doc.matrix
  const { layers } = doc.keymap
  const option = bytes.at(-1)!
  if (
    bytes.length !== 2 * layers * (rows * cols + 2 * doc.encoders) + 1 ||
    option >= (doc.layout_options?.length ?? 1)
  )
    throw Error('Invalid PQP keymap')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 0
  const word = () => view.getUint16(offset++ * 2, true)
  const keymap = Array.from({ length: layers }, () =>
    Array.from({ length: rows }, () => Array.from({ length: cols }, word)),
  )
  const encoders = Array.from({ length: layers }, () =>
    Array.from({ length: doc.encoders }, (): [number, number] => {
      const cw = word()
      return [word(), cw]
    }),
  )
  return { keymap, encoders, options: doc.layout_options ? [option] : [] }
}

export function encodeMap(state: MapState) {
  const words = state.keymap.flat(2)
  for (const layer of state.encoders) for (const [ccw, cw] of layer) words.push(cw, ccw)
  const view = new DataView(new ArrayBuffer(words.length * 2 + 1))
  words.forEach((value, i) => view.setUint16(2 * i, value, true))
  view.setUint8(words.length * 2, state.options[0] ?? 0)
  return new Uint8Array(view.buffer)
}
