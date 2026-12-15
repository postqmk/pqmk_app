import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { evaluateCondition } from '@/via/condition'
import {
  SUPPORTED_TYPES,
  decodeValue,
  encodeValue,
  menuItems,
  valueSize,
  type MenuItem,
  type MenuValue,
} from '@/via/menus'
import { useConnectionStore } from './connection'
import { useToastStore } from './toast'

const itemKey = (item: MenuItem) => `${item.content[1]}:${item.content[2]}`

/**
 * How long after the last change the values are saved. Saving writes the keyboard's EEPROM (wear-levelled flash on
 * some), so a slider being dragged is saved once it rests, not at every step.
 */
const SAVE_DELAY_MS = 1000

/** The values of the definition's menus (lighting, mostly), read from and written to the keyboard. */
export const useLightingStore = defineStore('lighting', () => {
  const values = ref<Record<string, MenuValue>>({})
  const loaded = ref(false)
  const busy = ref(false)
  /** Channels changed since the last save. */
  const unsaved = ref<number[]>([])

  const connection = useConnectionStore()
  const items = computed(() =>
    menuItems(connection.menus).filter((i) => SUPPORTED_TYPES.includes(i.type)),
  )

  function reset() {
    clearTimeout(saveTimer)
    values.value = {}
    loaded.value = false
    unsaved.value = []
  }

  function client() {
    const via = connection.via
    if (!via) throw new Error('No keyboard connected')
    return via
  }

  async function load() {
    const via = client()
    busy.value = true
    try {
      const next: Record<string, MenuValue> = {}
      for (const item of items.value) {
        const [, channel, valueId] = item.content
        next[itemKey(item)] = decodeValue(
          item,
          await via.getCustomValue(channel, valueId, valueSize(item)),
        )
      }
      values.value = next
      unsaved.value = []
      loaded.value = true
    } finally {
      busy.value = false
    }
  }

  function valueOf(item: MenuItem): MenuValue {
    return values.value[itemKey(item)] ?? [0, 0]
  }

  // Sliders send many values; send the latest one per item, one at a time
  const pending = new Map<string, { item: MenuItem; value: MenuValue }>()
  let sending: Promise<void> | null = null

  async function flush() {
    const via = client()
    while (pending.size) {
      const [key, { item, value }] = pending.entries().next().value!
      pending.delete(key)
      const [, channel, valueId] = item.content
      await via.setCustomValue(channel, valueId, encodeValue(item, value))
    }
  }

  function set(item: MenuItem, value: MenuValue): Promise<void> {
    values.value = { ...values.value, [itemKey(item)]: value }
    const channel = item.content[1]
    if (!unsaved.value.includes(channel)) unsaved.value.push(channel)
    pending.set(itemKey(item), { item, value })
    if (!sending) sending = flush().finally(() => (sending = null))
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      save().catch((e: unknown) => useToastStore().error(e, 'Could not save the lighting'))
    }, SAVE_DELAY_MS)
    return sending
  }

  let saveTimer: ReturnType<typeof setTimeout> | undefined

  /** Stores the changed values in the keyboard's EEPROM now, so they survive a restart. */
  async function save() {
    clearTimeout(saveTimer)
    await sending
    if (!unsaved.value.length) return
    // Changes made meanwhile are saved by the next save
    const channels = unsaved.value
    unsaved.value = []
    try {
      const via = client()
      for (const channel of channels) await via.saveCustom(channel)
    } catch (e) {
      unsaved.value = [...new Set([...channels, ...unsaved.value])]
      throw e
    }
  }

  function visible(condition: string | undefined): boolean {
    if (!condition) return true
    try {
      return evaluateCondition(condition, (name) => {
        const item = items.value.find((i) => i.content[0] === name)
        return item ? (valueOf(item)[0] ?? 0) : 0
      })
    } catch {
      return true
    }
  }

  return {
    values,
    loaded,
    busy,
    unsaved,
    items,
    reset,
    load,
    valueOf,
    set,
    save,
    visible,
  }
})
