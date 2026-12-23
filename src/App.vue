<script setup lang="ts">
import { onMounted, onBeforeUnmount, watch, ref } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import NavRail from '@/components/NavRail.vue'
import ToastHost from '@/components/ToastHost.vue'
import { useConnectionStore } from '@/stores/connection'
import { useToastStore } from '@/stores/toast'

const connection = useConnectionStore()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()

const confirmation = ref<HTMLDialogElement | null>(null)
watch(
  () => !!connection.progress,
  (open) => {
    if (open) confirmation.value?.showModal()
    else confirmation.value?.close()
  },
)
function beforeUnload(event: BeforeUnloadEvent) {
  if (connection.pendingEdits || connection.progress) event.preventDefault()
}
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('simulate')) return
  connection.init().catch((e: unknown) => toast.error(e))
})

// Leave keyboard pages when the keyboard goes away
watch(
  () => connection.ready,
  (ready) => {
    if (!ready && route.meta.keyboard) void router.push('/')
  },
)
</script>

<template>
  <div class="app">
    <NavRail />
    <div class="content">
      <RouterView />
    </div>
    <dialog
      ref="confirmation"
      class="confirmation card"
      aria-labelledby="confirm-title"
      @cancel.prevent
    >
      <h2 id="confirm-title">{{ connection.progress?.action }}</h2>
      <div role="status">
        <template v-if="connection.progress?.ready">
          <p>
            {{
              connection.pqp?.doc.confirm.length === 1
                ? 'Press the blinking key on the keyboard.'
                : 'Press the blinking keys together on the keyboard.'
            }}
          </p>
          <strong>{{ connection.pqp?.doc.confirm_legends?.join(' + ') }}</strong>
          <p class="body-small">Press any other key on the keyboard to cancel.</p>
        </template>
        <p v-else>Preparing the change. Wait before pressing any keys.</p>
      </div>
    </dialog>
    <ToastHost />
  </div>
</template>

<style scoped>
.confirmation {
  color: var(--on-surface);
  border: 0;
  width: min(400px, 90vw);
  text-align: center;
}
.confirmation:not([open]) {
  display: none;
}
.confirmation::backdrop {
  background: rgb(0 0 0 / 50%);
}
.confirmation strong {
  font-size: 24px;
  color: var(--primary);
}
.app {
  min-height: 100vh;
  display: flex;
}

.content {
  flex: 1;
  min-width: 0;
  padding: 12px 24px 32px 8px;
}

@media (max-width: 720px) {
  .content {
    padding: 12px 12px 96px;
  }
}
</style>
