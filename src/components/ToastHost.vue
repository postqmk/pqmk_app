<script setup lang="ts">
import { useToastStore } from '@/stores/toast'

const toast = useToastStore()
</script>

<template>
  <div class="toasts" aria-live="polite">
    <div v-for="t in toast.toasts" :key="t.id" class="toast" :class="t.kind" role="status">
      <span>{{ t.message }}</span>
      <button type="button" class="btn btn-text" @click="toast.dismiss(t.id)">Dismiss</button>
    </div>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 100;
  width: min(560px, calc(100vw - 32px));
}

@media (max-width: 720px) {
  .toasts {
    bottom: 84px;
  }
}

.toast {
  background: var(--on-surface);
  color: var(--surface-container-high);
  border-radius: 4px;
  padding: 4px 4px 4px 16px;
  min-height: 48px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  box-shadow: 0 4px 12px rgb(0 0 0 / 40%);
}

.toast span {
  flex: 1;
}

.toast.error {
  background: var(--error);
  color: #690005;
}

.toast .btn-text {
  color: inherit;
}
</style>
