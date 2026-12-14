<script setup lang="ts">
import { computed } from 'vue'

import { useSelectedKey } from '@/composables/useSelectedKey'
import {
  isBasic,
  joinTapHold,
  keycodeToString,
  KC_NO,
  MOD,
  modsToHuman,
  type HoldAction,
} from '@/keycodes'
import { useKeymapStore } from '@/stores/keymap'
import { useToastStore } from '@/stores/toast'

const keymap = useKeymapStore()
const toast = useToastStore()
const { key, parts, editingPress, turn } = useSelectedKey()

const HOLD_MODS: [string, number][] = [
  ['Ctrl', MOD.CTRL],
  ['Shift', MOD.SHIFT],
  ['Alt', MOD.ALT],
  ['GUI', MOD.GUI],
  ['Ctrl+Shift', MOD.CTRL | MOD.SHIFT],
  ['Ctrl+Alt', MOD.CTRL | MOD.ALT],
  ['Meh', 0x07],
  ['Hyper', 0x0f],
  ['Right Ctrl', MOD.RIGHT | MOD.CTRL],
  ['Right Shift', MOD.RIGHT | MOD.SHIFT],
  ['Right Alt', MOD.RIGHT | MOD.ALT],
  ['Right GUI', MOD.RIGHT | MOD.GUI],
]

/** LT() and MT() keep the tap keycode in 8 bits, so only basic keycodes can get a hold action. */
const canHold = computed(() => isBasic(parts.value.tap))

function holdValue(hold: HoldAction): string {
  if (hold.kind === 'layer') return `layer:${hold.layer}`
  if (hold.kind === 'mods') return `mods:${hold.mods}`
  return 'none'
}

const holdOptions = computed(() => {
  const list = [{ value: 'none', label: 'None' }]
  for (let l = 0; l < Math.min(keymap.layerCount, 16); l++)
    list.push({ value: `layer:${l}`, label: `Layer ${l}` })
  for (const [label, mods] of HOLD_MODS) list.push({ value: `mods:${mods}`, label })
  // Modifier combinations not in the list still show
  const current = parts.value.hold
  if (current.kind === 'mods' && !HOLD_MODS.some(([, m]) => m === current.mods))
    list.push({ value: holdValue(current), label: modsToHuman(current.mods) })
  return list
})

async function setHold(event: Event) {
  const k = key.value
  if (!k) return
  const value = (event.target as HTMLSelectElement).value
  const [kind, n] = value.split(':')
  const hold: HoldAction =
    kind === 'layer'
      ? { kind: 'layer', layer: Number(n) }
      : kind === 'mods'
        ? { kind: 'mods', mods: Number(n) }
        : { kind: 'none' }
  try {
    await keymap.setKeycode(k, joinTapHold(parts.value.tap, hold))
  } catch (e) {
    toast.error(e)
  }
}

async function clear() {
  if (!key.value) return
  try {
    await keymap.assignToSelection(KC_NO)
  } catch (e) {
    toast.error(e)
  }
}

async function copyToAll() {
  if (!key.value) return
  try {
    await keymap.copyToAllLayers(key.value)
    toast.show('Copied to all layers')
  } catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <section v-if="key" class="card card-alt panel" aria-label="Action">
    <div v-if="editingPress" class="fields">
      <div class="field active">
        <label for="tap">{{ parts.hold.kind === 'none' ? 'Action' : 'Tap action' }}</label>
        <input id="tap" class="mono" readonly :value="keycodeToString(parts.tap, keymap.context)" />
      </div>
      <template v-if="canHold">
        <div class="field">
          <label for="hold">Hold action</label>
          <select
            id="hold"
            :value="holdValue(parts.hold)"
            :disabled="keymap.busy"
            @change="setHold"
          >
            <option v-for="o in holdOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <p class="body-small">
          A hold action makes the key a layer-tap (LT) or mod-tap (MT): tap it for the action, hold
          it for the layer or modifier.
        </p>
      </template>
    </div>

    <div v-else-if="turn" class="fields">
      <div class="field active">
        <label for="turn">{{ turn.name }} action</label>
        <input
          id="turn"
          class="mono"
          readonly
          :value="keycodeToString(turn.code, keymap.context)"
        />
      </div>
      <p class="body-small">
        Each click of the knob taps this keycode once, so it has no hold action. Transparent (▽)
        uses the turn of the layer below.
      </p>
    </div>

    <div class="buttons">
      <button type="button" class="btn btn-text" :disabled="keymap.busy" @click="clear">
        Clear
      </button>
      <button type="button" class="btn btn-filled" :disabled="keymap.busy" @click="copyToAll">
        Copy to all layers
      </button>
    </div>
  </section>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  gap: 20px;
  --field-bg: var(--surface-container);
}

.fields {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.fields p {
  margin: -8px 0 0;
}

.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}
</style>
