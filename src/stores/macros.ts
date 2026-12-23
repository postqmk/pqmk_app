import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { keycodeToString, parseKeycode } from '@/keycodes'
import {
  decodeMacro,
  encodeMacroBuffer,
  macroFromText,
  macroToText,
  splitMacroBuffer,
  type MacroStep,
} from '@/via/macros'
import { ViaUnhandledError } from '@/via/protocol'
import { useConnectionStore } from './connection'

export const useMacrosStore = defineStore('macros', () => {
  const count = ref(0)
  const bufferSize = ref(0)
  const macros = ref<MacroStep[][]>([])
  const loaded = ref(false)
  /** The macros as last read from or written to the keyboard, to tell what changed. */
  const saved = ref('')
  const busy = ref(false)
  let original: Uint8Array | undefined

  const connection = useConnectionStore()

  const encoded = computed(() => {
    try {
      return { bytes: encodeMacroBuffer(macros.value), error: null }
    } catch (e) {
      return { bytes: null, error: e instanceof Error ? e.message : String(e) }
    }
  })
  /** Bytes in use; the buffer's last byte must stay 0. */
  const used = computed(() => encoded.value.bytes?.length ?? 0)
  const fits = computed(() => used.value <= bufferSize.value - 1)
  const dirty = computed(() => loaded.value && JSON.stringify(macros.value) !== saved.value)

  function reset() {
    original = undefined
    count.value = 0
    bufferSize.value = 0
    macros.value = []
    loaded.value = false
    saved.value = ''
  }

  function client() {
    const via = connection.via
    if (!via) throw new Error('No keyboard connected')
    return via
  }

  /** Reads how many macros the keyboard has, so the app knows whether to offer them. */
  async function loadCount() {
    if (connection.pqp) {
      const { macros, macro_bytes } = connection.pqp.doc.keymap
      if (
        !Number.isInteger(macros) ||
        macros < 0 ||
        macros > 255 ||
        !Number.isInteger(macro_bytes) ||
        macro_bytes < macros ||
        macro_bytes > 65535
      )
        throw Error('Invalid PQP macro capacity')
      count.value = connection.pqp.writable(2, 1) ? macros : 0
      bufferSize.value = macro_bytes
      return
    }
    const via = client()
    try {
      count.value = await via.getMacroCount()
      bufferSize.value = count.value ? await via.getMacroBufferSize() : 0
    } catch (e) {
      if (!(e instanceof ViaUnhandledError)) throw e
      count.value = 0
    }
  }

  async function load() {
    busy.value = true
    try {
      await loadCount()
      const buffer = !count.value
        ? new Uint8Array()
        : connection.pqp
          ? await connection.pqp.readMap(1)
          : await client().readMacroBuffer(bufferSize.value)
      if (connection.pqp && count.value) {
        if (buffer.length !== bufferSize.value) throw Error('Invalid macro buffer')
        original = buffer
      }
      macros.value = splitMacroBuffer(buffer, count.value).map(decodeMacro)
      saved.value = JSON.stringify(macros.value)
      loaded.value = true
    } finally {
      busy.value = false
    }
  }

  async function save() {
    const bytes = encoded.value.bytes
    if (!bytes) throw new Error(encoded.value.error ?? 'The macros can’t be saved')
    if (!fits.value) throw new Error('The macros don’t fit in the keyboard’s macro memory')
    busy.value = true
    try {
      if (connection.pqp) {
        const buffer = padded(bytes)
        await connection.pqp.writeMap(1, buffer, original)
        original = buffer
      } else await client().writeMacroBuffer(bytes, bufferSize.value)
      saved.value = JSON.stringify(macros.value)
    } finally {
      busy.value = false
    }
  }

  function revert() {
    if (saved.value) macros.value = JSON.parse(saved.value) as MacroStep[][]
  }

  async function resetAll() {
    if (connection.pqp) await connection.pqp.writeMap(1, new Uint8Array(bufferSize.value))
    else await client().resetMacros()
    await load()
  }

  function asText(): string[] {
    return macros.value.map((m) => macroToText(m, (c) => keycodeToString(c)))
  }

  function padded(bytes: Uint8Array) {
    if (bytes.length >= bufferSize.value) throw Error('Macros exceed keyboard capacity')
    const buffer = new Uint8Array(bufferSize.value)
    buffer.set(bytes)
    return buffer
  }

  async function parseText(texts: string[]) {
    if (!loaded.value) await load()
    if (connection.pqp && texts.length > count.value)
      throw Error('Too many macros for this keyboard')
    return macros.value.map((m, i) =>
      texts[i] !== undefined ? macroFromText(texts[i]!, (n) => parseKeycode(n)) : m,
    )
  }

  async function bufferFromText(texts: string[]) {
    return padded(encodeMacroBuffer(await parseText(texts)))
  }

  async function importText(texts: string[]) {
    macros.value = await parseText(texts)
    await save()
  }

  return {
    count,
    bufferSize,
    macros,
    loaded,
    busy,
    used,
    fits,
    dirty,
    encoded,
    reset,
    loadCount,
    load,
    save,
    revert,
    resetAll,
    asText,
    importText,
    bufferFromText,
  }
})
