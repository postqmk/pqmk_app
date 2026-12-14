<script setup lang="ts">
// The theme cards of the design's Settings · theme: each shows its theme's colours, whatever theme is in use
import { THEMES, setTheme, theme } from '@/theme'
import AppIcon from './AppIcon.vue'
import PqmkLogo from './PqmkLogo.vue'
</script>

<template>
  <div class="themes">
    <button
      v-for="t in THEMES"
      :key="t.id"
      type="button"
      class="theme"
      :class="[`theme-${t.id}`, { on: theme === t.id }]"
      :aria-pressed="theme === t.id"
      @click="setTheme(t.id)"
    >
      <span class="head">
        <span class="mark" aria-hidden="true"><PqmkLogo :size="28" /></span>
        <span class="names">
          <span class="name">{{ t.name }}</span>
          <span class="note">{{ t.note }}</span>
        </span>
        <span v-if="theme === t.id" class="check" aria-hidden="true">
          <AppIcon name="check" :size="16" :stroke="3" />
        </span>
      </span>
      <span class="mood">{{ t.mood }}</span>
      <span class="keys" aria-hidden="true">
        <span class="key">Q</span>
        <span class="key">W</span>
        <span class="key selected">E</span>
        <span class="key custom">Esc</span>
        <span class="key">T</span>
        <span class="knob-cell"><span class="knob" /></span>
      </span>
      <span class="foot" aria-hidden="true">
        <span class="chip filled">Upload</span>
        <span class="chip tonal">Compile</span>
        <span class="swatches">
          <span style="background: var(--primary)" />
          <span style="background: var(--mid)" />
          <span style="background: var(--primary-container)" />
          <span style="background: var(--surface-container-highest)" />
        </span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.themes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.theme {
  text-align: left;
  border-radius: 24px;
  background: var(--surface);
  color: var(--on-surface);
  border: 1px solid var(--outline-variant);
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  cursor: pointer;
}

.theme.on {
  border: 2px solid var(--primary);
  outline: 2px solid var(--primary);
  outline-offset: 2px;
  /* The thicker border mustn't move the content */
  padding: 19px;
}

.theme:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

.head {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
}

.mark {
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 12px;
  background: var(--primary-container);
  color: var(--on-primary-container);
  display: flex;
  align-items: center;
  justify-content: center;
}

.names {
  flex: 1;
  min-width: 0;
}

.name {
  display: block;
  font-size: 18px;
  font-weight: 500;
}

.note {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: var(--on-surface-variant);
}

.check {
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 50%;
  background: var(--primary);
  color: var(--on-primary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.mood {
  font-size: 13px;
  line-height: 18px;
  color: var(--on-surface-variant);
}

.keys {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 5px;
  width: 100%;
  border-radius: 14px;
  background: var(--surface-container-low);
  padding: 10px;
}

.key {
  height: 34px;
  border-radius: 7px;
  background: var(--surface-container-highest);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 500;
}

.key.selected {
  background: var(--primary-container);
  color: var(--on-primary-container);
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.key.custom {
  background: var(--key-custom);
}

.knob-cell {
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.knob {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--outline-variant);
  border: 3px solid var(--primary);
}

.foot {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.chip {
  height: 32px;
  padding: 0 16px;
  border-radius: 16px;
  font-size: 13px;
  font-weight: 500;
  display: flex;
  align-items: center;
}

.chip.filled {
  background: var(--primary);
  color: var(--on-primary);
}

.chip.tonal {
  background: var(--secondary-container);
  color: var(--on-secondary-container);
}

.swatches {
  margin-left: auto;
  display: flex;
  gap: 3px;
}

.swatches > span {
  width: 14px;
  height: 24px;
  border-radius: 4px;
}
</style>
