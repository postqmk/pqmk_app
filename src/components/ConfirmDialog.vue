<script setup lang="ts">
import { ref, watch } from 'vue'

defineProps<{ title: string; confirmLabel: string; danger?: boolean }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ confirm: [] }>()

const dialog = ref<HTMLDialogElement | null>(null)

watch(open, (value) => {
  if (value) dialog.value?.showModal()
  else dialog.value?.close()
})

// Confirm before closing: closing may clear what the page is asked to act on
function confirm() {
  emit('confirm')
  open.value = false
}
</script>

<template>
  <dialog ref="dialog" class="dialog" @close="open = false">
    <h2>{{ title }}</h2>
    <div class="body"><slot /></div>
    <div class="buttons">
      <button type="button" class="btn btn-text" @click="open = false">Cancel</button>
      <button
        type="button"
        class="btn"
        :class="danger ? 'btn-danger' : 'btn-filled'"
        @click="confirm"
      >
        {{ confirmLabel }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
.dialog {
  border: 0;
  border-radius: 28px;
  background: var(--surface-container-high);
  color: var(--on-surface);
  padding: 24px;
  width: min(420px, calc(100vw - 32px));
}

.dialog::backdrop {
  background: rgb(0 0 0 / 50%);
}

h2 {
  margin: 0 0 16px;
  font-size: 24px;
  font-weight: 400;
}

.body {
  font-size: 14px;
  line-height: 20px;
  color: var(--on-surface-variant);
}

.buttons {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 24px;
}
</style>
