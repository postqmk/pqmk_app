<script setup lang="ts">
import { computed, ref } from 'vue'

import {
  KeycodeParseError,
  keycodeToString,
  parseKeycode,
  searchKeycodes,
  type KeycodeContext,
  type PickerCategory,
} from '@/keycodes'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  categories: PickerCategory[]
  context: KeycodeContext
  hint?: string
  /** Only offer keycodes that pass, e.g. basic keycodes for a macro step. */
  filter?: (code: number) => boolean
}>()
const emit = defineEmits<{ pick: [code: number] }>()

const category = ref(props.categories[0]?.id ?? 'basic')
const query = ref('')
const any = ref('')
const anyError = ref<string | null>(null)

const shown = computed(() => {
  const list = query.value.trim()
    ? searchKeycodes(props.categories, query.value)
    : (props.categories.find((c) => c.id === category.value)?.keycodes ?? [])
  return props.filter ? list.filter((k) => props.filter!(k.code)) : list
})

function applyAny() {
  try {
    const code = parseKeycode(any.value, props.context)
    if (props.filter && !props.filter(code))
      throw new KeycodeParseError('That keycode can’t be used here')
    anyError.value = null
    emit('pick', code)
  } catch (e) {
    anyError.value = e instanceof Error ? e.message : String(e)
  }
}
</script>

<template>
  <section class="card picker" aria-label="Keycodes">
    <div class="head">
      <h2>Keycodes</h2>
      <span class="muted">{{ hint ?? 'Click a keycode to assign it to the selected key' }}</span>
    </div>
    <label class="search">
      <AppIcon name="search" :size="22" />
      <input
        v-model="query"
        type="search"
        aria-label="Search keycodes"
        placeholder="Search keycodes"
      />
    </label>
    <div v-if="!query.trim()" class="chips">
      <button
        v-for="c in categories"
        :key="c.id"
        type="button"
        :aria-pressed="c.id === category"
        @click="category = c.id"
      >
        {{ c.name }}
      </button>
      <button type="button" :aria-pressed="category === 'any'" @click="category = 'any'">
        Any
      </button>
    </div>
    <form v-if="category === 'any' && !query.trim()" class="any" @submit.prevent="applyAny">
      <div class="field" :class="{ invalid: anyError }">
        <label for="any-keycode">Keycode</label>
        <input
          id="any-keycode"
          v-model="any"
          class="mono"
          spellcheck="false"
          autocomplete="off"
          placeholder="LT(1, KC_ESC), LCTL(KC_C), 0x7C00 …"
        />
      </div>
      <button type="submit" class="btn btn-tonal">Assign</button>
      <p class="body-small" :class="{ error: anyError }">
        {{
          anyError ??
          'Any QMK keycode as in a keymap.c: names, MO() TG() TO() DF() OSL() TT() PDF() LT() MT() LM() OSM() TD(), modifier wrappers such as LCTL(), or a number.'
        }}
      </p>
    </form>
    <div v-else class="grid">
      <button
        v-for="k in shown"
        :key="k.code"
        type="button"
        class="code"
        :title="k.title"
        @click="emit('pick', k.code)"
      >
        <span class="label">{{ k.label || ' ' }}</span>
        <span class="name mono">{{ keycodeToString(k.code, context) }}</span>
      </button>
      <p v-if="!shown.length" class="body-small">No keycodes match.</p>
    </div>
  </section>
</template>

<style scoped>
.picker {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
}

.search {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 56px;
  border-radius: 28px;
  background: var(--surface-container-high);
  padding: 0 20px;
  color: var(--on-surface-variant);
}

.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--on-surface);
  font-size: 16px;
  outline: none;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.chips button {
  height: 32px;
  border-radius: 8px;
  padding: 0 16px;
  border: 1px solid var(--outline);
  background: transparent;
  color: var(--on-surface-variant);
  font-size: 14px;
  font-weight: 500;
}

.chips button[aria-pressed='true'] {
  background: var(--secondary-container);
  border-color: var(--secondary-container);
  color: var(--on-secondary-container);
}

/*
 * The same height for every category and search, so the page doesn't grow and shrink: 420px, or the room
 * left when the page gives the picker a height and sets --picker-grid-basis and --picker-grid-min to 0.
 */
.grid,
.any {
  flex: 1 1 var(--picker-grid-basis, 420px);
  min-height: var(--picker-grid-min, 168px);
  align-content: start;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  gap: 8px;
  overflow-y: auto;
  padding-right: 4px;
}

.code {
  min-height: 56px;
  border-radius: 12px;
  border: 1px solid var(--outline-variant);
  background: var(--surface-container);
  color: var(--on-surface);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 2px;
  padding: 8px 12px;
  text-align: left;
  min-width: 0;
}

.code:hover {
  border-color: var(--outline);
  background: var(--surface-container-high);
}

.label {
  font-size: 14px;
  font-weight: 500;
}

.name {
  font-size: 11px;
  color: var(--on-surface-variant);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.any {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px;
  align-items: center;
  --field-bg: var(--surface-container-low);
}

.any p {
  grid-column: 1 / -1;
  margin: 0;
}

.error {
  color: var(--error);
}
</style>
