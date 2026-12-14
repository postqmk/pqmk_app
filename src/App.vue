<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import NavRail from '@/components/NavRail.vue'
import ToastHost from '@/components/ToastHost.vue'
import { useConnectionStore } from '@/stores/connection'
import { useToastStore } from '@/stores/toast'

const connection = useConnectionStore()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()

onMounted(() => {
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
    <ToastHost />
  </div>
</template>

<style scoped>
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
