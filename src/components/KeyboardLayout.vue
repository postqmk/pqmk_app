<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import type { KeyLegend } from '@/keycodes'
import { layoutBounds, type LayoutKey } from '@/via/definition'

const props = defineProps<{
  keys: LayoutKey[]
  legend: (key: LayoutKey) => KeyLegend
  title?: (key: LayoutKey) => string
  selectedId?: string | null
  /** Draw knobs for encoder keys (the keymap page); otherwise they are plain keys. */
  knobs?: boolean
  /** At most this share of the window’s height, e.g. 0.32, so the rest of the page fits under it. */
  heightShare?: number
}>()
const emit = defineEmits<{ select: [key: LayoutKey] }>()

const GAP = 6
const MAX_UNIT = 64
const MIN_UNIT = 34

const container = ref<HTMLElement | null>(null)
const width = ref(1000)
const windowHeight = ref(window.innerHeight)
let observer: ResizeObserver | null = null

function onResize() {
  windowHeight.value = window.innerHeight
}

onMounted(() => {
  window.addEventListener('resize', onResize)
  if (!container.value) return
  observer = new ResizeObserver(([entry]) => {
    if (entry) width.value = entry.contentRect.width
  })
  observer.observe(container.value)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', onResize)
})

const bounds = computed(() => layoutBounds(props.keys))
const unit = computed(() => {
  const b = bounds.value
  let u = b.w ? width.value / b.w : MAX_UNIT
  if (props.heightShare && b.h) u = Math.min(u, (windowHeight.value * props.heightShare) / b.h)
  return Math.max(MIN_UNIT, Math.min(MAX_UNIT, u))
})

const placed = computed(() => {
  const u = unit.value
  const b = bounds.value
  return props.keys.map((key) => {
    const left = (key.x - b.x) * u
    const top = (key.y - b.y) * u
    const legend = props.legend(key)
    return {
      key,
      legend,
      knob: props.knobs && key.encoder !== undefined,
      style: {
        left: `${left + GAP / 2}px`,
        top: `${top + GAP / 2}px`,
        width: `${key.w * u - GAP}px`,
        height: `${key.h * u - GAP}px`,
        ...(key.r
          ? {
              transform: `rotate(${key.r}deg)`,
              transformOrigin: `${(key.rx - key.x) * u - GAP / 2}px ${(key.ry - key.y) * u - GAP / 2}px`,
            }
          : {}),
      },
    }
  })
})

const size = computed(() => ({
  width: `${bounds.value.w * unit.value}px`,
  height: `${bounds.value.h * unit.value}px`,
}))
const small = computed(() => unit.value < 50)
</script>

<template>
  <div ref="container" class="layout-wrap">
    <div class="layout" :class="{ small }" :style="size">
      <button
        v-for="p in placed"
        :key="p.key.id"
        type="button"
        class="key"
        :class="{
          selected: p.key.id === selectedId,
          custom: p.legend.custom,
          knob: p.knob,
          empty: !p.legend.label,
        }"
        :style="p.style"
        :title="title?.(p.key)"
        :aria-label="
          p.knob
            ? `Rotary encoder ${p.key.encoder}`
            : p.legend.label + (p.legend.sub ? `, ${p.legend.sub}` : '')
        "
        :aria-pressed="p.key.id === selectedId"
        @click="emit('select', p.key)"
      >
        <template v-if="p.knob">
          <span class="dial"><span class="mark" /></span>
        </template>
        <template v-else>
          <span class="label">{{ p.legend.label }}</span>
          <span v-if="p.legend.sub" class="sub">{{ p.legend.sub }}</span>
        </template>
      </button>
    </div>
  </div>
</template>

<style scoped>
.layout-wrap {
  width: 100%;
  overflow-x: auto;
}

.layout {
  position: relative;
  margin: 0 auto;
}

.key {
  position: absolute;
  border-radius: 10px;
  border: 0;
  outline: 2px solid transparent;
  outline-offset: 1px;
  background: var(--surface-container-highest);
  color: var(--on-surface);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  padding: 0 2px;
  font-size: 13px;
  font-weight: 500;
  line-height: 17px;
  overflow: hidden;
  transition: background 0.1s;
}

.small .key {
  font-size: 11px;
  line-height: 14px;
  border-radius: 8px;
}

.key:hover {
  background: color-mix(in srgb, var(--surface-container-highest), var(--on-surface) 8%);
}

.key.custom {
  background: var(--key-custom);
}

.key.custom:hover {
  background: color-mix(in srgb, var(--key-custom), var(--on-surface) 8%);
}

.key.selected {
  background: var(--primary-container);
  color: var(--on-primary-container);
  outline-color: var(--primary);
}

.label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sub {
  font-size: 10px;
  line-height: 12px;
  font-weight: 400;
  color: var(--on-surface-variant);
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.small .sub {
  display: none;
}

.key.selected .sub {
  color: var(--on-primary-container);
}

.key.knob,
.key.knob:hover {
  background: transparent;
  outline: 0;
}

.dial {
  width: min(46px, 90%);
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--outline-variant);
  border: 3px solid var(--outline);
  display: flex;
  justify-content: center;
  padding-top: 5px;
}

.key.knob.selected .dial {
  border-color: var(--primary);
}

.mark {
  width: 3px;
  height: 12px;
  border-radius: 2px;
  background: var(--on-surface);
}
</style>
