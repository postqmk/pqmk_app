<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import DeviceSwitcher from '@/components/DeviceSwitcher.vue'
import KeycodePicker from '@/components/KeycodePicker.vue'
import PageHeader from '@/components/PageHeader.vue'
import { isBasic, keyLegend, keycodeToString, parseKeycode, pickerCategories } from '@/keycodes'
import { useMacrosStore } from '@/stores/macros'
import { useToastStore } from '@/stores/toast'
import { macroFromText, macroToText, type MacroStep } from '@/via/macros'

const macros = useMacrosStore()
const toast = useToastStore()

const selected = ref(0)
const focusedStep = ref<number | null>(null)
const asText = ref(false)
const text = ref('')
const textError = ref<string | null>(null)
const confirmReset = ref(false)

onMounted(async () => {
  if (macros.loaded) return
  try {
    await macros.load()
  } catch (e) {
    toast.error(e, 'Could not read the macros')
  }
})

const steps = computed(() => macros.macros[selected.value] ?? [])

// Only basic keycodes can be pressed in a macro
const categories = computed(() =>
  pickerCategories({ layerCount: 0, macroCount: 0, lighting: false }).filter((c) =>
    c.keycodes.some((k) => isBasic(k.code) && k.code > 1),
  ),
)
const keyFilter = (code: number) => isBasic(code) && code > 1

const KINDS: { value: MacroStep['kind']; label: string }[] = [
  { value: 'text', label: 'Type text' },
  { value: 'tap', label: 'Tap key' },
  { value: 'down', label: 'Press key' },
  { value: 'up', label: 'Release key' },
  { value: 'delay', label: 'Wait' },
]

function summary(m: MacroStep[]): string {
  if (!m.length) return 'Empty'
  return macroToText(m, (c) => keyLegend(c).label)
}

function mutate(fn: (list: MacroStep[]) => void) {
  const list = steps.value.map((s) => ({ ...s }))
  fn(list)
  macros.macros[selected.value] = list
}

function setKind(i: number, kind: MacroStep['kind']) {
  mutate((list) => {
    const old = list[i]
    const keycode = old && 'keycode' in old ? old.keycode : 0x04
    list[i] =
      kind === 'text'
        ? { kind, text: '' }
        : kind === 'delay'
          ? { kind, ms: 100 }
          : { kind, keycode }
  })
  focusedStep.value = i
}

function add(kind: MacroStep['kind']) {
  mutate((list) =>
    list.push(
      kind === 'text'
        ? { kind, text: '' }
        : kind === 'delay'
          ? { kind, ms: 100 }
          : { kind, keycode: 0x04 },
    ),
  )
  focusedStep.value = steps.value.length - 1
}

function move(i: number, by: number) {
  mutate((list) => {
    const [step] = list.splice(i, 1)
    if (step) list.splice(i + by, 0, step)
  })
  focusedStep.value = i + by
}

function remove(i: number) {
  mutate((list) => list.splice(i, 1))
  focusedStep.value = null
}

function setText(i: number, value: string) {
  mutate((list) => {
    list[i] = { kind: 'text', text: value }
  })
}

function setDelay(i: number, value: string) {
  mutate((list) => {
    list[i] = { kind: 'delay', ms: Math.max(0, Math.min(99999, Number(value) || 0)) }
  })
}

function pick(code: number) {
  const i = focusedStep.value
  const step = i !== null ? steps.value[i] : undefined
  if (i !== null && step && 'keycode' in step) {
    mutate((list) => {
      list[i] = { kind: step.kind, keycode: code }
    })
  } else {
    mutate((list) => list.push({ kind: 'tap', keycode: code }))
    focusedStep.value = steps.value.length - 1
  }
}

watch([asText, selected], () => {
  if (asText.value) {
    text.value = macroToText(steps.value, (c) => keycodeToString(c))
    textError.value = null
  }
})

function applyText() {
  try {
    const parsed = macroFromText(text.value, (n) => {
      const code = parseKeycode(n)
      if (!keyFilter(code)) throw new Error(`${n} is not a basic keycode`)
      return code
    })
    macros.macros[selected.value] = parsed
    textError.value = null
  } catch (e) {
    textError.value = e instanceof Error ? e.message : String(e)
  }
}

async function save() {
  try {
    await macros.save()
    toast.show('Macros saved on the keyboard')
  } catch (e) {
    toast.error(e)
  }
}

async function resetAll() {
  try {
    await macros.resetAll()
    toast.show('Macros cleared')
  } catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <main class="page">
    <PageHeader title="Macros">
      <span class="chip">
        Memory
        <span class="meter"
          ><span
            :style="{
              width: `${Math.min(100, (macros.used / Math.max(1, macros.bufferSize - 1)) * 100)}%`,
            }"
        /></span>
        {{ macros.used }} / {{ Math.max(0, macros.bufferSize - 1) }} bytes ·
        {{ macros.count }} macros
      </span>
      <DeviceSwitcher />
      <template #actions>
        <button
          type="button"
          class="btn btn-text"
          :disabled="macros.busy"
          @click="confirmReset = true"
        >
          Clear all
        </button>
        <button
          type="button"
          class="btn btn-tonal"
          :disabled="!macros.dirty || macros.busy"
          @click="macros.revert()"
        >
          Revert
        </button>
        <button
          type="button"
          class="btn btn-filled"
          :disabled="!macros.dirty || macros.busy || !macros.fits || !!macros.encoded.error"
          @click="save"
        >
          Save to keyboard
        </button>
      </template>
    </PageHeader>

    <p v-if="macros.encoded.error" class="error" role="alert">{{ macros.encoded.error }}</p>
    <p v-else-if="!macros.fits" class="error" role="alert">
      The macros don’t fit in the keyboard’s macro memory.
    </p>

    <div v-if="macros.loaded" class="layout">
      <aside class="card list" aria-label="Macros">
        <button
          v-for="(m, i) in macros.macros"
          :key="i"
          type="button"
          class="macro"
          :aria-pressed="i === selected"
          @click="((selected = i), (focusedStep = null))"
        >
          <span class="mono slot">M{{ i }}</span>
          <span class="summary">{{ summary(m) }}</span>
        </button>
      </aside>

      <section class="card editor" aria-label="Macro steps">
        <div class="row-between">
          <h2>
            Macro {{ selected }} <span class="mono muted code">MC_{{ selected }}</span>
          </h2>
          <button type="button" class="btn btn-text" @click="asText = !asText">
            {{ asText ? 'Edit as steps' : 'Edit as text' }}
          </button>
        </div>

        <template v-if="asText">
          <div class="field" :class="{ invalid: textError }">
            <label for="macro-text">Macro</label>
            <textarea
              id="macro-text"
              v-model="text"
              class="mono"
              rows="5"
              spellcheck="false"
              @input="applyText"
            />
          </div>
          <p class="body-small" :class="{ error: textError }">
            {{
              textError ??
              'Text is typed as it is. {KC_A} taps a key, {+KC_LSFT} presses it, {-KC_LSFT} releases it, {KC_LCTL,KC_C} presses a chord, and {100} waits 100 ms.'
            }}
          </p>
        </template>

        <template v-else>
          <ol v-if="steps.length" class="steps">
            <li
              v-for="(step, i) in steps"
              :key="i"
              :class="{ focused: focusedStep === i }"
              @click="focusedStep = i"
            >
              <span class="mono num">{{ i + 1 }}</span>
              <div class="field kind">
                <label :for="`kind-${i}`">Step</label>
                <select
                  :id="`kind-${i}`"
                  :value="step.kind"
                  @change="
                    setKind(i, ($event.target as HTMLSelectElement).value as MacroStep['kind'])
                  "
                >
                  <option v-for="k in KINDS" :key="k.value" :value="k.value">{{ k.label }}</option>
                </select>
              </div>
              <div v-if="step.kind === 'text'" class="field grow">
                <label :for="`text-${i}`">Text</label>
                <input
                  :id="`text-${i}`"
                  :value="step.text"
                  spellcheck="false"
                  @input="setText(i, ($event.target as HTMLInputElement).value)"
                />
              </div>
              <div v-else-if="step.kind === 'delay'" class="field grow">
                <label :for="`delay-${i}`">Milliseconds</label>
                <input
                  :id="`delay-${i}`"
                  type="number"
                  min="0"
                  max="99999"
                  :value="step.ms"
                  @input="setDelay(i, ($event.target as HTMLInputElement).value)"
                />
              </div>
              <div v-else class="field grow" :class="{ active: focusedStep === i }">
                <label :for="`key-${i}`">Key</label>
                <input
                  :id="`key-${i}`"
                  class="mono"
                  readonly
                  :value="keycodeToString(step.keycode)"
                  @focus="focusedStep = i"
                />
              </div>
              <div class="step-actions">
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="Move up"
                  :disabled="i === 0"
                  @click.stop="move(i, -1)"
                >
                  <AppIcon name="up" :size="20" />
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="Move down"
                  :disabled="i === steps.length - 1"
                  @click.stop="move(i, 1)"
                >
                  <AppIcon name="down" :size="20" />
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="Remove step"
                  @click.stop="remove(i)"
                >
                  <AppIcon name="trash" :size="20" />
                </button>
              </div>
            </li>
          </ol>
          <p v-else class="muted">This macro does nothing yet. Add steps, or pick keys below.</p>
          <div class="add">
            <button
              v-for="k in KINDS"
              :key="k.value"
              type="button"
              class="btn btn-outlined"
              @click="add(k.value)"
            >
              + {{ k.label }}
            </button>
          </div>
        </template>
      </section>
    </div>
    <p v-else class="muted">{{ macros.busy ? 'Reading the macros…' : '' }}</p>

    <KeycodePicker
      v-if="macros.loaded && !asText"
      :categories="categories"
      :context="{}"
      :filter="keyFilter"
      hint="Click a key to set the selected step, or to add a tap"
      @pick="pick"
    />

    <ConfirmDialog
      v-model="confirmReset"
      title="Clear all macros?"
      confirm-label="Clear"
      danger
      @confirm="resetAll"
    >
      Every macro on the keyboard is deleted. This can’t be undone.
    </ConfirmDialog>
  </main>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.meter {
  width: 80px;
  height: 4px;
  border-radius: 2px;
  background: var(--outline-variant);
  overflow: hidden;
}

.meter span {
  display: block;
  height: 100%;
  background: var(--primary);
}

.error {
  color: var(--error);
  margin: 0;
}

.layout {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: flex-start;
}

.list {
  flex: 1 1 220px;
  max-width: 300px;
  padding: 16px 12px;
  border-radius: 24px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 560px;
  overflow-y: auto;
}

.macro {
  min-height: 48px;
  border: 0;
  border-radius: 24px;
  background: transparent;
  color: var(--on-surface);
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 16px;
  font-size: 14px;
  text-align: left;
}

.macro[aria-pressed='true'] {
  background: var(--secondary-container);
  color: var(--on-secondary-container);
}

.slot {
  font-size: 11px;
  width: 28px;
  color: var(--on-surface-variant);
}

.summary {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.editor {
  flex: 999 1 520px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  --field-bg: var(--surface-container-low);
}

.code {
  font-size: 14px;
}

.steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.steps li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px;
  border-radius: 16px;
}

.steps li.focused {
  background: var(--surface-container);
  --field-bg: var(--surface-container);
}

.num {
  width: 24px;
  text-align: right;
  color: var(--on-surface-variant);
  font-size: 12px;
}

.kind {
  flex: 0 0 160px;
}

.grow {
  flex: 1;
  min-width: 0;
}

.step-actions {
  display: flex;
}

.add {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.add .btn {
  height: 32px;
  padding: 0 14px;
  border-radius: 8px;
}
</style>
