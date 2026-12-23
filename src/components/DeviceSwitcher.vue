<script setup lang="ts">
import { computed } from 'vue'

import { deviceLabel, useConnectionStore } from '@/stores/connection'
import { useToastStore } from '@/stores/toast'

/** The keyboards this site may open; select one to switch to it. */
const connection = useConnectionStore()
const toast = useToastStore()

const devices = computed(() => connection.devices)

async function pick(device: HIDDevice) {
  if (device === connection.device) return
  try {
    await connection.connect(device)
  } catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <div v-if="devices.length > 1" class="switcher" role="group" aria-label="Keyboard">
    <button
      v-for="(device, i) in devices"
      :key="i"
      type="button"
      :aria-pressed="device === connection.device"
      @click="pick(device)"
    >
      {{ deviceLabel(device) }}
    </button>
  </div>
  <span v-else-if="connection.device" class="chip chip-outline">{{
    (connection.pqp ? 'PQP · ' : 'VIA · ') + deviceLabel(connection.device)
  }}</span>
</template>

<style scoped>
.switcher {
  display: flex;
  border: 1px solid var(--outline);
  border-radius: 8px;
  overflow: hidden;
  height: 32px;
}

button {
  border: 0;
  background: transparent;
  color: var(--on-surface);
  padding: 0 12px;
  font-size: 14px;
  font-weight: 500;
}

button + button {
  border-left: 1px solid var(--outline);
}

button[aria-pressed='true'] {
  background: var(--secondary-container);
  color: var(--on-secondary-container);
}
</style>
