import { computed } from 'vue'

import type { IconName } from '@/components/icons'
import { keyLegend, splitTapHold } from '@/keycodes'
import { useKeymapStore, type EncoderSlot } from '@/stores/keymap'

export interface KnobSlot {
  id: EncoderSlot
  name: string
  icon: IconName
  code: number
}

/** The selected key or knob on the current layer, and which of a knob's actions is being edited. */
export function useSelectedKey() {
  const keymap = useKeymapStore()

  const key = computed(() => keymap.selectedKey)
  const isKnob = computed(() => key.value?.encoder !== undefined)
  const code = computed(() =>
    key.value ? keymap.keycodeAt(keymap.layer, key.value.row, key.value.col) : 0,
  )
  const legend = computed(() => keyLegend(code.value, keymap.context))
  const parts = computed(() => splitTapHold(code.value))
  const position = computed(() => (key.value ? `ROW ${key.value.row} · COL ${key.value.col}` : ''))

  /** A knob's actions: turning it (when the firmware lets VIA change that) and pressing it. */
  const slots = computed(() => {
    const k = key.value
    if (!k || k.encoder === undefined) return []
    const list: KnobSlot[] = []
    if (keymap.encodersSupported)
      list.push({
        id: 'ccw',
        name: 'Turn left',
        icon: 'ccw',
        code: keymap.encoderAt(keymap.layer, k.encoder, false),
      })
    list.push({ id: 'press', name: 'Press', icon: 'press', code: code.value })
    if (keymap.encodersSupported)
      list.push({
        id: 'cw',
        name: 'Turn right',
        icon: 'cw',
        code: keymap.encoderAt(keymap.layer, k.encoder, true),
      })
    return list
  })

  /** Whether the key itself (a knob's press) is being edited, rather than a turn. */
  const editingPress = computed(
    () => !isKnob.value || !keymap.encodersSupported || keymap.encoderSlot === 'press',
  )

  /** The turn being edited, when a knob's turn is picked. */
  const turn = computed(() =>
    editingPress.value ? undefined : slots.value.find((s) => s.id === keymap.encoderSlot),
  )

  return { key, isKnob, code, legend, parts, position, slots, editingPress, turn }
}
