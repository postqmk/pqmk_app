<script setup lang="ts">
/**
 * A handle on the right edge of its parent that changes the parent's width: drag it, or focus it and use the arrow
 * keys, Home and End. Double-clicking goes back to the automatic width (null).
 */
import { ref } from 'vue'

const props = defineProps<{
  /** The width set, or null for the layout's own. */
  modelValue: number | null
  min: number
  max: number
  label: string
}>()
const emit = defineEmits<{ 'update:modelValue': [width: number | null] }>()

const STEP = 16
const handle = ref<HTMLElement | null>(null)
const dragging = ref(false)
let startX = 0
let startWidth = 0

const clamp = (w: number) => Math.round(Math.min(props.max, Math.max(props.min, w)))

function current(): number {
  return props.modelValue ?? handle.value?.parentElement?.getBoundingClientRect().width ?? props.min
}

function down(event: PointerEvent) {
  if (event.button !== 0) return
  event.preventDefault()
  handle.value?.setPointerCapture(event.pointerId)
  dragging.value = true
  startX = event.clientX
  startWidth = current()
}

function move(event: PointerEvent) {
  if (dragging.value) emit('update:modelValue', clamp(startWidth + event.clientX - startX))
}

function up(event: PointerEvent) {
  dragging.value = false
  handle.value?.releasePointerCapture(event.pointerId)
}

function key(event: KeyboardEvent) {
  const to: Record<string, number> = {
    ArrowLeft: current() - STEP,
    ArrowRight: current() + STEP,
    Home: props.min,
    End: props.max,
  }
  const width = to[event.key]
  if (width === undefined) return
  event.preventDefault()
  emit('update:modelValue', clamp(width))
}
</script>

<template>
  <div
    ref="handle"
    class="resize-handle"
    :class="{ dragging }"
    role="separator"
    aria-orientation="vertical"
    :aria-label="label"
    :aria-valuenow="Math.round(current())"
    :aria-valuemin="min"
    :aria-valuemax="max"
    tabindex="0"
    title="Drag to resize; double-click for the automatic width"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @keydown="key"
    @dblclick="emit('update:modelValue', null)"
  />
</template>

<style scoped>
/* Sits in the gap to the right of its parent, which must be positioned */
.resize-handle {
  position: absolute;
  top: 24px;
  bottom: 24px;
  right: -12px;
  width: 8px;
  cursor: col-resize;
  touch-action: none;
  border-radius: 4px;
  z-index: 1;
}

.resize-handle::after {
  content: '';
  position: absolute;
  inset: 0 2px;
  border-radius: 2px;
  background: var(--primary);
  opacity: 0;
  transition: opacity 0.15s;
}

.resize-handle:hover::after,
.resize-handle:focus-visible::after,
.resize-handle.dragging::after {
  opacity: 1;
}

.resize-handle:focus-visible {
  outline: none;
}
</style>
