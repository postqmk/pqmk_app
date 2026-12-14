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
    const via = client()
    busy.value = true
    try {
      await loadCount()
      const buffer = count.value ? await via.readMacroBuffer(bufferSize.value) : new Uint8Array()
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
      await client().writeMacroBuffer(bytes, bufferSize.value)
      saved.value = JSON.stringify(macros.value)
    } finally {
      busy.value = false
    }
  }

  function revert() {
    if (saved.value) macros.value = JSON.parse(saved.value) as MacroStep[][]
  }

  async function resetAll() {
    await client().resetMacros()
    await load()
  }

  function asText(): string[] {
    return macros.value.map((m) => macroToText(m, (c) => keycodeToString(c)))
  }

  async function importText(texts: string[]) {
    if (!loaded.value) await load()
    macros.value = macros.value.map((m, i) =>
      texts[i] !== undefined ? macroFromText(texts[i]!, (n) => parseKeycode(n)) : m,
    )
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
  }
})
