<script setup lang="ts" generic="T extends string | number">
defineProps<{
  options: { value: T; label: string; disabled?: boolean }[]
  /** Smaller, squarer buttons, as used for the keyboard switcher. */
  small?: boolean
  /** Show a check mark on the selected button. */
  check?: boolean
  label?: string
}>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <div class="segmented" :class="{ small }" role="group" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="option.value === model"
      :disabled="option.disabled"
      @click="model = option.value"
    >
      <svg
        v-if="check && option.value === model"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M5 12l5 5 9-10" />
      </svg>
      {{ option.label }}
    </button>
  </div>
</template>

<style scoped>
.segmented {
  display: inline-flex;
  border: 1px solid var(--outline);
  border-radius: 20px;
  overflow: hidden;
  height: 40px;
  max-width: 100%;
  overflow-x: auto;
}

.segmented.small {
  border-radius: 8px;
  height: 32px;
}

button {
  border: 0;
  background: transparent;
  color: var(--on-surface);
  padding: 0 16px;
  font-size: 14px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.small button {
  padding: 0 12px;
}

button + button {
  border-left: 1px solid var(--outline);
}

button[aria-pressed='true'] {
  background: var(--secondary-container);
  color: var(--on-secondary-container);
}

button:hover:not([aria-pressed='true'], :disabled) {
  background: var(--state-hover);
}
</style>
