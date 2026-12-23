<script setup lang="ts">
import AppIcon from './AppIcon.vue'
</script>

<template>
  <nav aria-label="PQMK projects" class="projects">
    <a href="https://github.com/postqmk/pqmk_firmware" target="_blank" rel="noopener noreferrer">
      <AppIcon name="chip" />
      <span>Firmware<small class="mono">postqmk/pqmk_firmware</small></span>
      <AppIcon name="external" :size="16" />
    </a>
    <a href="https://github.com/postqmk/pqmk_app" target="_blank" rel="noopener noreferrer">
      <AppIcon name="scripts" />
      <span>Configurator<small class="mono">postqmk/pqmk_app</small></span>
      <AppIcon name="external" :size="16" />
    </a>
  </nav>
</template>

<style scoped>
.projects {
  width: min(560px, 100%);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(250px, 100%), 1fr));
  gap: 12px;
}
a {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 18px 16px;
  border: 1px solid var(--outline-variant);
  border-radius: 20px;
  text-decoration: none;
}
a:hover,
a:focus-visible {
  border-color: var(--primary);
  background: var(--state-hover);
}
span {
  font-size: 16px;
  font-weight: 500;
  color: var(--on-surface);
}
small {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  font-weight: 400;
  color: var(--on-surface-variant);
  overflow-wrap: anywhere;
}
</style>
