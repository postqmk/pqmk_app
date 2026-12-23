<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import DeviceSwitcher from '@/components/DeviceSwitcher.vue'
import KeyboardLayout from '@/components/KeyboardLayout.vue'
import KeycodePicker from '@/components/KeycodePicker.vue'
import PageHeader from '@/components/PageHeader.vue'
import SegmentedButtons from '@/components/SegmentedButtons.vue'
import SelectedKeyHeader from '@/components/SelectedKeyHeader.vue'
import SelectedKeyPanel from '@/components/SelectedKeyPanel.vue'
import {
  isBasic,
  joinTapHold,
  keyLegend,
  keycodeToString,
  pickerCategories,
  splitTapHold,
  keycodeTitle,
} from '@/keycodes'
import { useConnectionStore } from '@/stores/connection'
import { useKeymapStore, type SavedLayout } from '@/stores/keymap'
import { useMacrosStore } from '@/stores/macros'
import { useToastStore } from '@/stores/toast'
import type { LayoutKey } from '@/via/definition'
import { downloadJson, pickFile } from '@/util/files'

const connection = useConnectionStore()
const keymap = useKeymapStore()
const macros = useMacrosStore()
const toast = useToastStore()

const layers = computed(() =>
  Array.from({ length: keymap.layerCount }, (_, i) => ({ value: i, label: `Layer ${i}` })),
)

const categories = computed(() =>
  pickerCategories({
    layerCount: keymap.layerCount,
    macroCount: macros.count,
    lighting: !!connection.definition?.keycodes?.includes('qmk_lighting'),
    customKeycodes: connection.definition?.customKeycodes,
  }),
)

function codeFor(key: LayoutKey): number {
  return keymap.keycodeAt(keymap.layer, key.row, key.col)
}

function legend(key: LayoutKey) {
  return keyLegend(codeFor(key), keymap.context)
}

function title(key: LayoutKey) {
  const code = codeFor(key)
  return `${keycodeToString(code, keymap.context)} — ${keycodeTitle(code, keymap.context)}`
}

function select(key: LayoutKey) {
  if (keymap.selectedKeyId !== key.id && key.encoder !== undefined && keymap.encodersSupported)
    keymap.encoderSlot = 'cw'
  keymap.selectedKeyId = key.id
}

async function pick(code: number) {
  const key = keymap.selectedKey
  if (!key) {
    toast.show('Select a key first')
    return
  }
  try {
    const editingPress =
      key.encoder === undefined || !keymap.encodersSupported || keymap.encoderSlot === 'press'
    const { hold } = splitTapHold(codeFor(key))
    // On a layer-tap or mod-tap key, a basic keycode replaces what tapping does and keeps the hold action
    if (editingPress && hold.kind !== 'none' && isBasic(code))
      await keymap.setKeycode(key, joinTapHold(code, hold))
    else await keymap.assignToSelection(code)
  } catch (e) {
    toast.error(e)
  }
}

async function undo() {
  try {
    await keymap.undo()
  } catch (e) {
    toast.error(e)
  }
}

async function redo() {
  try {
    await keymap.redo()
  } catch (e) {
    toast.error(e)
  }
}

function onKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, select')) return
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return
  event.preventDefault()
  void (event.shiftKey ? redo() : undo())
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

async function applyMap() {
  try {
    await keymap.applyMap()
    toast.show('Keymap saved on the keyboard')
  } catch (e) {
    toast.error(e)
  }
}

async function exportLayout() {
  try {
    if (connection.pqp && macros.count && !macros.loaded) await macros.load()
    const saved = keymap.exportLayout()
    downloadJson(`${saved.name.replace(/[^\w.-]+/g, '_')}.layout.json`, saved)
  } catch (e) {
    toast.error(e)
  }
}

const importing = ref<SavedLayout | null>(null)
const confirmImport = ref(false)

async function chooseImport() {
  const file = await pickFile('.json,application/json')
  if (!file) return
  try {
    const data = JSON.parse(await file.text()) as SavedLayout
    if (!Array.isArray(data.layers) || typeof data.vendorProductId !== 'number')
      throw new Error(`${file.name} is not a saved layout`)
    importing.value = data
    confirmImport.value = true
  } catch (e) {
    toast.error(e, 'Could not read the layout')
  }
}

async function doImport() {
  if (!importing.value) return
  try {
    await keymap.importLayout(importing.value)
    toast.show('Layout written to the keyboard')
  } catch (e) {
    toast.error(e, 'Could not load the layout')
  } finally {
    importing.value = null
  }
}

async function setOption(group: number, event: Event) {
  try {
    await keymap.setOption(group, Number((event.target as HTMLSelectElement).value))
  } catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <main class="page">
    <PageHeader title="Keymap">
      <DeviceSwitcher />
      <template #actions>
        <button
          type="button"
          class="icon-btn"
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          :disabled="!keymap.undoStack.length || keymap.busy"
          @click="undo"
        >
          <AppIcon name="undo" :size="22" />
        </button>
        <button
          type="button"
          class="icon-btn"
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          :disabled="!keymap.redoStack.length || keymap.busy"
          @click="redo"
        >
          <AppIcon name="redo" :size="22" />
        </button>
        <button
          v-if="keymap.writable"
          type="button"
          class="btn btn-text"
          :disabled="keymap.busy || keymap.dirty || !!(connection.pqp && macros.dirty)"
          @click="chooseImport"
        >
          Load layout
        </button>
        <button type="button" class="btn btn-tonal" @click="exportLayout">Export layout</button>
        <template v-if="connection.pqp">
          <span v-if="!keymap.writable" class="chip chip-outline">Read-only</span>
          <template v-else>
            <button
              v-if="keymap.dirty"
              class="btn btn-text"
              :disabled="keymap.busy"
              @click="keymap.load().catch(toast.error)"
            >
              Discard edits
            </button>
            <button
              class="btn btn-filled"
              :disabled="!keymap.dirty || keymap.busy"
              @click="applyMap"
            >
              Apply keymap
            </button>
          </template>
        </template>
      </template>
    </PageHeader>

    <div class="toolbar">
      <SegmentedButtons v-model="keymap.layer" :options="layers" check label="Layer" />
      <div v-for="(option, group) in keymap.layoutOptionList" :key="group" class="field option">
        <label :for="`option-${group}`">{{ option.name }}</label>
        <select
          :id="`option-${group}`"
          :disabled="!keymap.writable || keymap.busy"
          :value="keymap.options[group] ?? 0"
          @change="setOption(group, $event)"
        >
          <option v-for="(choice, i) in option.choices" :key="i" :value="i">{{ choice }}</option>
        </select>
      </div>
      <div class="legend">
        <span><span class="swatch custom" />Custom action</span>
        <span><span class="swatch selected" />Selected</span>
      </div>
    </div>

    <section class="card keyboard" aria-label="Keyboard layout">
      <KeyboardLayout
        :keys="keymap.keys"
        :legend="legend"
        :title="title"
        :selected-id="keymap.selectedKeyId"
        knobs
        :height-share="0.32"
        @select="select"
      />
    </section>

    <div
      v-if="keymap.writable"
      class="bottom"
      :inert="keymap.busy"
      :class="{ joined: keymap.selectedKey }"
    >
      <SelectedKeyHeader class="selection" />
      <KeycodePicker
        class="picker"
        :categories="categories"
        :context="keymap.context"
        @pick="pick"
      />
      <SelectedKeyPanel class="action" />
    </div>

    <ConfirmDialog
      v-model="confirmImport"
      title="Load layout?"
      confirm-label="Write to keyboard"
      @confirm="doImport"
    >
      This replaces the keymap{{ importing?.macros ? ' and macros' : '' }} on the keyboard with the
      layout from the file{{ importing ? ` (${importing.name})` : '' }}.
      {{
        connection.pqp
          ? 'Confirm on the keyboard to write the layout.'
          : 'Changes are written straight away.'
      }}
    </ConfirmDialog>
  </main>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.option {
  --field-bg: var(--surface);
  min-width: 160px;
}

.option select {
  height: 40px;
}

.legend {
  margin-left: auto;
  display: flex;
  gap: 16px;
  font-size: 12px;
  color: var(--on-surface-variant);
}

.legend > span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.swatch {
  width: 12px;
  height: 12px;
  border-radius: 3px;
}

.swatch.custom {
  background: var(--key-custom);
}

.swatch.selected {
  background: var(--primary-container);
  outline: 2px solid var(--primary);
}

.keyboard {
  padding: 24px;
}

.bottom {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.picker {
  min-width: 0;
}

/*
 * In one column (narrow windows and phones) the selected key and a knob's turn / press buttons come above
 * the keycodes, and its action below them.
 */
@media (max-width: 1099px) {
  .bottom {
    grid-template-areas: 'selection' 'picker' 'action';
  }

  .selection {
    grid-area: selection;
  }

  .picker {
    grid-area: picker;
  }

  .action {
    grid-area: action;
  }
}

/*
 * Side by side, the selected key and its action make one card next to the keycodes, and the page fills the
 * window: the keycode grid takes the height that's left, so the page doesn't grow with the category shown.
 * When the selected key's card or the picker needs more room, the page grows and scrolls.
 * (44px is the content's top and bottom padding.)
 */
@media (min-width: 1100px) {
  .page {
    min-height: calc(100dvh - 44px);
  }

  .bottom {
    flex: 1 1 0;
    grid-template-columns: minmax(0, 2fr) minmax(320px, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas: 'picker selection' 'picker action';
    row-gap: 0;
    align-items: start;
  }

  .selection {
    grid-area: selection;
  }

  .picker {
    grid-area: picker;
    align-self: stretch;
    /* Below this, the page scrolls instead */
    min-height: 360px;
    --picker-grid-basis: 0;
    --picker-grid-min: 0;
  }

  .action {
    grid-area: action;
  }

  .joined .selection {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
    padding-bottom: 12px;
  }

  .joined .action {
    border-top-left-radius: 0;
    border-top-right-radius: 0;
    padding-top: 8px;
  }
}
</style>
