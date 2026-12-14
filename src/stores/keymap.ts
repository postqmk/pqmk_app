import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { keycodeToString, parseKeycode, type KeycodeContext } from '@/keycodes'
import {
  layoutOptions as definitionLayoutOptions,
  packLayoutOptions,
  unpackLayoutOptions,
  vendorProductId,
  visibleKeys,
  type LayoutKey,
} from '@/via/definition'
import { ViaUnhandledError } from '@/via/protocol'
import { useConnectionStore } from './connection'
import { useMacrosStore } from './macros'

/** One change, kept for undo. */
type Edit =
  | { kind: 'key'; layer: number; row: number; col: number; before: number; after: number }
  | { kind: 'encoder'; layer: number; encoder: number; cw: boolean; before: number; after: number }

/** What the keymap page has selected: a key, or for a knob one of its three actions. */
export type EncoderSlot = 'ccw' | 'press' | 'cw'

/** A saved layout, in VIA's format, so files move between VIA and this app. */
export interface SavedLayout {
  name: string
  vendorProductId: number
  layers: string[][]
  macros?: string[]
  encoders?: [string, string][][]
}

export const useKeymapStore = defineStore('keymap', () => {
  const layerCount = ref(0)
  /** keymap[layer][row][col] */
  const keymap = ref<number[][][]>([])
  /** encoders[layer][encoder] = [counter-clockwise, clockwise] */
  const encoders = ref<[number, number][][]>([])
  /** Whether the firmware lets VIA change the encoders (ENCODER_MAP_ENABLE). */
  const encodersSupported = ref(false)
  const options = ref<number[]>([])
  const layer = ref(0)
  const selectedKeyId = ref<string | null>(null)
  const encoderSlot = ref<EncoderSlot>('cw')
  const undoStack = ref<Edit[][]>([])
  const redoStack = ref<Edit[][]>([])
  const busy = ref(false)

  const connection = useConnectionStore()

  const context = computed<KeycodeContext>(() => ({
    customKeycodes: connection.definition?.customKeycodes,
  }))
  const layoutOptionList = computed(() =>
    connection.definition ? definitionLayoutOptions(connection.definition) : [],
  )
  const keys = computed<LayoutKey[]>(() =>
    connection.layout ? visibleKeys(connection.layout, options.value) : [],
  )
  const selectedKey = computed(() => keys.value.find((k) => k.id === selectedKeyId.value) ?? null)

  function reset() {
    layerCount.value = 0
    keymap.value = []
    encoders.value = []
    encodersSupported.value = false
    options.value = []
    layer.value = 0
    selectedKeyId.value = null
    undoStack.value = []
    redoStack.value = []
  }

  function client() {
    const via = connection.via
    if (!via) throw new Error('No keyboard connected')
    return via
  }

  async function load() {
    const via = client()
    const def = connection.definition
    const layout = connection.layout
    if (!def || !layout) return
    reset()
    layerCount.value = await via.getLayerCount()
    keymap.value = await via.readKeymap(layerCount.value, def.matrix.rows, def.matrix.cols)
    encodersSupported.value = layout.encoders.length > 0
    const enc: [number, number][][] = []
    try {
      for (let l = 0; l < layerCount.value && encodersSupported.value; l++) {
        const row: [number, number][] = []
        for (const e of layout.encoders)
          row[e] = [await via.getEncoder(l, e, false), await via.getEncoder(l, e, true)]
        enc.push(row)
      }
    } catch (e) {
      if (!(e instanceof ViaUnhandledError)) throw e
      encodersSupported.value = false
    }
    encoders.value = enc
    const labels = layoutOptionList.value
    options.value = labels.length ? unpackLayoutOptions(await via.getLayoutOptions(), labels) : []
    // Start with a key selected, as the design does: the first knob, else the first key
    selectedKeyId.value =
      (keys.value.find((k) => k.encoder !== undefined) ?? keys.value[0])?.id ?? null
  }

  function keycodeAt(l: number, row: number, col: number): number {
    return keymap.value[l]?.[row]?.[col] ?? 0
  }

  function encoderAt(l: number, encoder: number, cw: boolean): number {
    return encoders.value[l]?.[encoder]?.[cw ? 1 : 0] ?? 0
  }

  async function apply(edit: Edit, value: number) {
    const via = client()
    if (edit.kind === 'key') {
      await via.setKeycode(edit.layer, edit.row, edit.col, value)
      const row = keymap.value[edit.layer]?.[edit.row]
      if (row) row[edit.col] = value
    } else {
      await via.setEncoder(edit.layer, edit.encoder, edit.cw, value)
      const pair = encoders.value[edit.layer]?.[edit.encoder]
      if (pair) pair[edit.cw ? 1 : 0] = value
    }
  }

  async function commit(edits: Edit[]) {
    const changed = edits.filter((e) => e.before !== e.after)
    if (!changed.length) return
    busy.value = true
    try {
      for (const e of changed) await apply(e, e.after)
      undoStack.value.push(changed)
      redoStack.value = []
    } finally {
      busy.value = false
    }
  }

  function keyEdit(l: number, key: Pick<LayoutKey, 'row' | 'col'>, code: number): Edit {
    return {
      kind: 'key',
      layer: l,
      row: key.row,
      col: key.col,
      before: keycodeAt(l, key.row, key.col),
      after: code,
    }
  }

  async function setKeycode(key: Pick<LayoutKey, 'row' | 'col'>, code: number, l = layer.value) {
    await commit([keyEdit(l, key, code)])
  }

  async function setEncoder(encoder: number, cw: boolean, code: number, l = layer.value) {
    await commit([
      { kind: 'encoder', layer: l, encoder, cw, before: encoderAt(l, encoder, cw), after: code },
    ])
  }

  /** Assigns a keycode to what's selected: the key, or the knob action being edited. */
  async function assignToSelection(code: number) {
    const key = selectedKey.value
    if (!key) return
    if (key.encoder !== undefined && encodersSupported.value && encoderSlot.value !== 'press')
      await setEncoder(key.encoder, encoderSlot.value === 'cw', code)
    else await setKeycode(key, code)
  }

  async function copyToAllLayers(key: LayoutKey) {
    const edits: Edit[] = []
    for (let l = 0; l < layerCount.value; l++) {
      if (key.encoder !== undefined && encodersSupported.value && encoderSlot.value !== 'press') {
        const cw = encoderSlot.value === 'cw'
        edits.push({
          kind: 'encoder',
          layer: l,
          encoder: key.encoder,
          cw,
          before: encoderAt(l, key.encoder, cw),
          after: encoderAt(layer.value, key.encoder, cw),
        })
      } else edits.push(keyEdit(l, key, keycodeAt(layer.value, key.row, key.col)))
    }
    await commit(edits)
  }

  async function undo() {
    const edits = undoStack.value.pop()
    if (!edits) return
    busy.value = true
    try {
      for (const e of [...edits].reverse()) await apply(e, e.before)
      redoStack.value.push(edits)
    } finally {
      busy.value = false
    }
  }

  async function redo() {
    const edits = redoStack.value.pop()
    if (!edits) return
    busy.value = true
    try {
      for (const e of edits) await apply(e, e.after)
      undoStack.value.push(edits)
    } finally {
      busy.value = false
    }
  }

  async function setOption(group: number, choice: number) {
    const next = [...options.value]
    next[group] = choice
    await client().setLayoutOptions(packLayoutOptions(next, layoutOptionList.value))
    options.value = next
    if (selectedKeyId.value && !keys.value.some((k) => k.id === selectedKeyId.value))
      selectedKeyId.value = null
  }

  /** Puts back the keymap the firmware was built with. */
  async function resetToDefaults() {
    await client().resetKeymap()
    await load()
  }

  function exportLayout(): SavedLayout {
    const def = connection.definition
    if (!def) throw new Error('No keyboard connected')
    const ctx = context.value
    const macros = useMacrosStore()
    return {
      name: def.name,
      vendorProductId: vendorProductId(def),
      layers: keymap.value.map((rows) => rows.flat().map((code) => keycodeToString(code, ctx))),
      ...(macros.loaded ? { macros: macros.asText() } : {}),
      ...(encodersSupported.value
        ? {
            encoders: encoders.value.map((row) =>
              row.map(
                ([ccw, cw]) =>
                  [keycodeToString(ccw, ctx), keycodeToString(cw, ctx)] as [string, string],
              ),
            ),
          }
        : {}),
    }
  }

  /** Writes a saved layout to the keyboard. Its keycodes are checked before anything is written. */
  async function importLayout(saved: SavedLayout) {
    const def = connection.definition
    if (!def) throw new Error('No keyboard connected')
    if (saved.vendorProductId !== vendorProductId(def))
      throw new Error(`This layout is for another keyboard (${saved.name})`)
    const { rows, cols } = def.matrix
    const ctx = context.value
    const parsed = saved.layers.slice(0, layerCount.value).map((names, l) => {
      if (names.length !== rows * cols)
        throw new Error(`Layer ${l} has ${names.length} keys, expected ${rows * cols}`)
      const codes = names.map((n) => parseKeycode(n, ctx))
      return Array.from({ length: rows }, (_, r) => codes.slice(r * cols, (r + 1) * cols))
    })
    const encs = (saved.encoders ?? []).map((row) =>
      row.map(([a, b]) => [parseKeycode(a, ctx), parseKeycode(b, ctx)]),
    )
    busy.value = true
    try {
      const via = client()
      // Layers the file doesn't have stay as they are
      const full = keymap.value.map((layerRows, l) => parsed[l] ?? layerRows)
      await via.writeKeymap(full)
      if (encodersSupported.value) {
        for (const [l, row] of encs.entries()) {
          if (l >= layerCount.value) break
          for (const [e, pair] of row.entries()) {
            if (!connection.layout?.encoders.includes(e)) continue
            await via.setEncoder(l, e, false, pair[0] ?? 0)
            await via.setEncoder(l, e, true, pair[1] ?? 0)
          }
        }
      }
      if (saved.macros) await useMacrosStore().importText(saved.macros)
    } finally {
      busy.value = false
    }
    await load()
  }

  return {
    layerCount,
    keymap,
    encoders,
    encodersSupported,
    options,
    layer,
    selectedKeyId,
    selectedKey,
    encoderSlot,
    undoStack,
    redoStack,
    busy,
    context,
    layoutOptionList,
    keys,
    reset,
    load,
    keycodeAt,
    encoderAt,
    setKeycode,
    setEncoder,
    assignToSelection,
    copyToAllLayers,
    undo,
    redo,
    setOption,
    resetToDefaults,
    exportLayout,
    importLayout,
  }
})
