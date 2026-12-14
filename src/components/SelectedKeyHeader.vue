<script setup lang="ts">
import { useSelectedKey } from '@/composables/useSelectedKey'
import { keycodeToString } from '@/keycodes'
import { useKeymapStore } from '@/stores/keymap'
import AppIcon from './AppIcon.vue'

const keymap = useKeymapStore()
const { key, isKnob, legend, position, slots, editingPress } = useSelectedKey()
</script>

<template>
  <section class="card card-alt header" aria-label="Selected key">
    <template v-if="key">
      <div>
        <div class="overline">Selected {{ isKnob ? 'knob' : 'key' }} · {{ position }}</div>
        <h2 class="headline">
          <template v-if="isKnob">Rotary encoder {{ key.encoder }}</template>
          <template v-else
            >{{ legend.label || 'None'
            }}<span v-if="legend.sub" class="muted"> · {{ legend.sub }}</span></template
          >
        </h2>
      </div>

      <div v-if="isKnob" class="slots-wrap">
        <div class="muted small">Pick a keycode to assign it to the highlighted action</div>
        <div
          class="slots"
          :style="{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }"
        >
          <button
            v-for="s in slots"
            :key="s.id"
            type="button"
            class="slot"
            :aria-pressed="editingPress ? s.id === 'press' : s.id === keymap.encoderSlot"
            @click="keymap.encoderSlot = s.id"
          >
            <AppIcon :name="s.icon" />
            <span class="slot-name">{{ s.name }}</span>
            <span class="mono slot-code">{{ keycodeToString(s.code, keymap.context) }}</span>
          </button>
        </div>
        <p v-if="!keymap.encodersSupported" class="body-small">
          This firmware doesn’t let VIA change what turning the knob does (it needs
          ENCODER_MAP_ENABLE).
        </p>
      </div>
    </template>
    <p v-else class="muted">Select a key on the keyboard to change it.</p>
  </section>
</template>

<style scoped>
.header {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.header > p {
  margin: 0;
}

.headline {
  margin: 4px 0 0;
  font-size: 28px;
  font-weight: 400;
  line-height: 36px;
}

.small {
  font-size: 14px;
}

.slots-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.slots-wrap p {
  margin: 0;
}

.slots {
  display: grid;
  gap: 8px;
}

.slot {
  border-radius: 16px;
  border: 1px solid var(--outline-variant);
  background: var(--surface-container-high);
  color: var(--on-surface);
  padding: 12px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.slot[aria-pressed='true'] {
  border: 2px solid var(--primary);
  background: var(--primary-container);
}

.slot-name {
  font-size: 13px;
  font-weight: 500;
}

.slot-code {
  font-size: 11px;
  color: var(--on-surface-variant);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
