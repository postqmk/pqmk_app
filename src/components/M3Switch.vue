<script setup lang="ts">
defineProps<{ label: string; disabled?: boolean }>()
const model = defineModel<boolean>({ required: true })
</script>

<template>
  <button
    type="button"
    class="switch"
    role="switch"
    :aria-checked="model"
    :aria-label="label"
    :disabled="disabled"
    @click="model = !model"
  >
    <span class="knob" />
  </button>
</template>

<style scoped>
.switch {
  width: 52px;
  height: 32px;
  flex: none;
  border-radius: 16px;
  border: 2px solid var(--outline);
  background: var(--surface-container-highest);
  display: flex;
  align-items: center;
  justify-content: flex-start;
  padding: 0 4px;
  transition: background 0.15s;
}

.knob {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--outline);
  transition:
    width 0.15s,
    height 0.15s;
}

.switch[aria-checked='true'] {
  background: var(--primary);
  border-color: var(--primary);
  justify-content: flex-end;
}

.switch[aria-checked='true'] .knob {
  width: 24px;
  height: 24px;
  background: var(--on-primary);
}
</style>
