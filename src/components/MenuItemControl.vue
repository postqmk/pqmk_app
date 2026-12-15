<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { keycodeToString, parseKeycode } from '@/keycodes'
import { useLightingStore } from '@/stores/lighting'
import { useToastStore } from '@/stores/toast'
import { dropdownOptions, rangeOf, toggleValues, type MenuItem } from '@/via/menus'
import M3Switch from './M3Switch.vue'

const props = defineProps<{ item: MenuItem }>()
const lighting = useLightingStore()
const toast = useToastStore()

const id = computed(() => `menu-${props.item.content[1]}-${props.item.content[2]}`)
const value = computed(() => lighting.valueOf(props.item))

function set(next: number[]) {
  lighting.set(props.item, next).catch((e: unknown) => toast.error(e))
}

const range = computed(() => rangeOf(props.item))
const options = computed(() => dropdownOptions(props.item))
const toggle = computed({
  get: () => value.value[0] === toggleValues(props.item)[1],
  set: (on: boolean) => set([toggleValues(props.item)[on ? 1 : 0]]),
})

// QMK keeps hue and saturation in 0..255
const swatch = computed(() => {
  const h = Math.round(((value.value[0] ?? 0) / 255) * 360)
  const s = Math.round(((value.value[1] ?? 0) / 255) * 100)
  return `hsl(${h} ${s}% ${100 - s / 2}%)`
})

const keycodeText = ref('')
watch(
  () => value.value[0],
  (v) => (keycodeText.value = keycodeToString(v ?? 0)),
  { immediate: true },
)
function setKeycode() {
  try {
    set([parseKeycode(keycodeText.value)])
  } catch (e) {
    toast.error(e)
  }
}

const percent = computed(() => {
  const [lo, hi] = range.value
  return Math.round((((value.value[0] ?? 0) - lo) / Math.max(1, hi - lo)) * 100)
})
</script>

<template>
  <div v-if="item.type === 'range'" class="control">
    <div class="row-between">
      <label :for="id">{{ item.label }}</label>
      <span class="mono muted">{{ percent }}%</span>
    </div>
    <input
      :id="id"
      type="range"
      :min="range[0]"
      :max="range[1]"
      :value="value[0]"
      @input="set([Number(($event.target as HTMLInputElement).value)])"
    />
  </div>

  <div v-else-if="item.type === 'dropdown'" class="field">
    <label :for="id">{{ item.label }}</label>
    <select
      :id="id"
      :value="value[0]"
      @change="set([Number(($event.target as HTMLSelectElement).value)])"
    >
      <option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option>
    </select>
  </div>

  <div v-else-if="item.type === 'toggle'" class="row-between toggle">
    <span>{{ item.label }}</span>
    <M3Switch v-model="toggle" :label="item.label" />
  </div>

  <div v-else-if="item.type === 'color'" class="control color">
    <div class="row-between">
      <span>{{ item.label }}</span>
      <span class="swatch" :style="{ background: swatch }" />
    </div>
    <label class="sub" :for="`${id}-h`">Hue</label>
    <input
      :id="`${id}-h`"
      class="hue"
      type="range"
      min="0"
      max="255"
      :value="value[0]"
      @input="set([Number(($event.target as HTMLInputElement).value), value[1] ?? 0])"
    />
    <label class="sub" :for="`${id}-s`">Saturation</label>
    <input
      :id="`${id}-s`"
      type="range"
      min="0"
      max="255"
      :value="value[1]"
      @input="set([value[0] ?? 0, Number(($event.target as HTMLInputElement).value)])"
    />
  </div>

  <form v-else-if="item.type === 'keycode'" class="keycode" @submit.prevent="setKeycode">
    <div class="field">
      <label :for="id">{{ item.label }}</label>
      <input :id="id" v-model="keycodeText" class="mono" spellcheck="false" />
    </div>
    <button type="submit" class="btn btn-tonal">Set</button>
  </form>
</template>

<style scoped>
.control {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 14px;
}

.toggle {
  min-height: 40px;
  font-size: 16px;
}

.swatch {
  width: 32px;
  height: 20px;
  border-radius: 6px;
  border: 1px solid var(--outline-variant);
}

.sub {
  font-size: 12px;
  color: var(--on-surface-variant);
}

.hue {
  appearance: none;
  height: 12px;
  border-radius: 6px;
  background: linear-gradient(to right, red, yellow, lime, cyan, blue, magenta, red);
}

.hue::-webkit-slider-thumb {
  appearance: none;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--on-surface);
  border: 2px solid var(--surface);
}

.hue::-moz-range-thumb {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--on-surface);
  border: 2px solid var(--surface);
}

.keycode {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px;
  align-items: center;
}
</style>
