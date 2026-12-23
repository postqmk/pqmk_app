<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { useConnectionStore } from '@/stores/connection'
import { useMacrosStore } from '@/stores/macros'
import AppIcon from './AppIcon.vue'
import type { IconName } from './icons'
import PqmkLogo from './PqmkLogo.vue'

const connection = useConnectionStore()
const macros = useMacrosStore()

// Pages for what the connected keyboard supports; the script editor and settings work without one
const items = computed(() => {
  const list: { name: string; icon: IconName; to: string }[] = []
  if (connection.ready) {
    list.push({ name: 'Keymap', icon: 'keymap', to: '/keymap' })
    if (macros.count > 0) list.push({ name: 'Macros', icon: 'macros', to: '/macros' })
    if (connection.pqp?.has('power')) list.push({ name: 'Power', icon: 'power', to: '/power' })
    if (connection.menus.length || connection.pqp?.sub(3)?.settings?.length)
      list.push({ name: 'Lighting', icon: 'lighting', to: '/lighting' })
  }
  list.push({ name: 'Scripts', icon: 'scripts', to: '/scripts' })
  list.push({ name: 'Settings', icon: 'settings', to: '/settings' })
  return list
})
</script>

<template>
  <nav class="rail" aria-label="Main">
    <RouterLink to="/" class="logo" aria-label="PQMK home">
      <PqmkLogo :size="34" />
    </RouterLink>
    <RouterLink v-for="item in items" :key="item.to" :to="item.to" class="item">
      <span class="pill"><AppIcon :name="item.icon" /></span>
      <span>{{ item.name }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.rail {
  flex: 0 0 88px;
  padding: 16px 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  position: sticky;
  top: 0;
  height: 100vh;
}

.logo {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  background: var(--primary-container);
  color: var(--on-primary-container);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 8px;
}

.item {
  width: 80px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  text-decoration: none;
  color: var(--on-surface-variant);
  font-size: 12px;
  font-weight: 500;
  padding: 4px 0;
}

.pill {
  width: 56px;
  height: 32px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.item:hover .pill {
  background: var(--state-hover);
}

.item.router-link-active {
  color: var(--on-surface);
}

.item.router-link-active .pill {
  background: var(--secondary-container);
}

@media (max-width: 720px) {
  .rail {
    position: fixed;
    bottom: 0;
    top: auto;
    left: 0;
    right: 0;
    height: auto;
    flex-direction: row;
    justify-content: center;
    background: var(--surface-container);
    z-index: 10;
    padding: 8px 4px;
  }

  .item {
    min-width: 0;
    font-size: 11px;
  }
  .pill {
    max-width: 100%;
  }
  .logo {
    display: none;
  }
}
</style>
