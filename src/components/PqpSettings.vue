<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useConnectionStore } from '@/stores/connection'
import { useToastStore } from '@/stores/toast'
import { supported, visible, type Setting } from '@/pqp/settings'
import type { Subsystem } from '@/pqp/description'
import type { SettingAction } from '@/pqp/session'
import M3Switch from './M3Switch.vue'

const props = defineProps<{ sub: Subsystem }>()
const connection = useConnectionStore()
const toast = useToastStore()
const settings = computed(() => props.sub.settings?.filter(supported) ?? [])
const groups = computed(() => {
  const groups =
    props.sub.groups?.map((g) => ({
      label: g.label,
      items: settings.value.filter((s) => g.settings.includes(s.id)),
    })) ?? []
  const remaining = settings.value.filter((s) => !groups.some((g) => g.items.includes(s)))
  const name = props.sub.name.split('.').at(-1)!.replaceAll('_', ' ')
  if (remaining.length)
    groups.push({
      label: props.sub.id === 5 ? 'Sleep timer' : name.charAt(0).toUpperCase() + name.slice(1),
      items: remaining,
    })
  return groups.filter((g) => g.items.length)
})

const live = ref<Record<number, number[]>>({})
const draft = ref<Record<number, number[]>>({})
const busy = ref(false)
const unavailable = ref<number[]>([])
const id = (s: Setting) => 'setting-' + props.sub.id + '-' + s.id
function update(s: Setting, value: number[]) {
  live.value[s.id] = value
  draft.value[s.id] = [...value]
}
async function refresh() {
  const session = connection.pqp
  if (!session) return
  busy.value = true
  live.value = {}
  draft.value = {}
  unavailable.value = []
  for (const s of settings.value) {
    try {
      const data = await session.setting(props.sub.id, s, 'get')
      if (connection.pqp !== session) return
      update(s, data)
    } catch {
      unavailable.value.push(s.id)
    }
  }
  busy.value = false
}
watch(() => props.sub, refresh, { immediate: true })

async function change(s: Setting, action: SettingAction) {
  const session = connection.pqp
  if (!session || busy.value) return
  busy.value = true
  try {
    const next = await session.setting(
      props.sub.id,
      s,
      action,
      action === 'save' ? live.value[s.id] : draft.value[s.id],
    )
    update(s, next)
    // The value component of HSV and brightness are the same byte.
    if (props.sub.id === 3 && [2, 4, 6, 8].includes(s.id)) {
      const other = settings.value.find(
        (item) => item.id === (s.id % 4 === 0 ? s.id - 2 : s.id + 2),
      )
      if (other) update(other, await session.setting(3, other, 'get'))
    }
    if (action === 'save') toast.show(s.label + ' saved')
    if (action === 'set' && s.access === 'volatile') toast.show(s.label + ' applied until restart')
  } catch (e) {
    update(s, live.value[s.id]!)
    toast.error(e, s.label)
    if (e instanceof Error && e.message === 'BUSY') await refresh()
  } finally {
    busy.value = false
  }
}
function channelMax(s: Setting, index: number) {
  return props.sub.id === 3 && index === 2
    ? (settings.value.find((item) => item.id === s.id - 2)?.max ?? 255)
    : 255
}
function preview(s: Setting) {
  if (s.consent === 'open' && s.access === 'persistent') void change(s, 'set')
}
</script>

<template>
  <section v-for="group in groups" :key="group.label" class="card group">
    <h2>{{ group.label }}</h2>
    <template v-for="s in group.items" :key="s.id">
      <div v-if="unavailable.includes(s.id)" class="row-between muted">
        {{ s.label }} unavailable
        <button class="btn btn-text" :disabled="busy" @click="refresh">Retry</button>
      </div>
      <form v-else-if="draft[s.id] && visible(s, live)" @submit.prevent="change(s, 'set')">
        <p v-if="s.access === 'read'" class="row-between">
          {{ s.label }} <span>{{ live[s.id]?.join(', ') }} {{ s.unit }}</span>
        </p>
        <template v-else>
          <div v-if="s.type === 'enum'" class="field">
            <label :for="id(s)">{{ s.label }}</label>
            <select :id="id(s)" v-model="draft[s.id]![0]" :disabled="busy" @change="preview(s)">
              <option
                v-if="!s.choices?.some((c) => c[0] === live[s.id]?.[0])"
                :value="live[s.id]?.[0]"
                disabled
              >
                Unknown ({{ live[s.id]?.[0] }})
              </option>
              <option v-for="[value, label] in s.choices" :key="value" :value="value">
                {{ label }}
              </option>
            </select>
          </div>
          <div v-else-if="s.type === 'bool'" class="row-between">
            {{ s.label }}
            <M3Switch
              :model-value="!!draft[s.id]![0]"
              :disabled="busy"
              :label="s.label"
              @update:model-value="
                (value) => {
                  draft[s.id] = [+value]
                  preview(s)
                }
              "
            />
          </div>
          <template v-else-if="s.type === 'hsv'">
            <span>{{ s.label }}</span>
            <label
              v-for="(label, index) in ['Hue', 'Saturation', 'Value']"
              :key="index"
              class="channel body-small"
            >
              {{ label }}
              <input
                v-model.number="draft[s.id]![index]"
                type="range"
                min="0"
                :max="channelMax(s, index)"
                :class="{ hue: index === 0 }"
                :disabled="busy"
                @change="preview(s)"
              />
              {{ draft[s.id]![index] }}
            </label>
          </template>
          <template v-else-if="s.type === 'u8'">
            <label :for="id(s)" class="row-between"
              >{{ s.label }}
              <span class="mono muted">{{ draft[s.id]![0] }} {{ s.unit }}</span></label
            >
            <input
              :id="id(s)"
              v-model.number="draft[s.id]![0]"
              type="range"
              :min="s.min"
              :max="s.max"
              :step="s.step"
              :disabled="busy"
              @change="preview(s)"
            />
          </template>
          <div v-else class="field">
            <label :for="id(s)">{{ s.label }} {{ s.unit }}</label>
            <input
              :id="id(s)"
              v-model.number="draft[s.id]![0]"
              type="number"
              :min="s.min"
              :max="s.max"
              :step="s.step"
              required
              :disabled="busy"
              @change="preview(s)"
            />
          </div>
          <div class="actions">
            <span v-if="s.access === 'volatile'" class="body-small muted"
              >{{
                s.min !== undefined && s.max !== undefined
                  ? s.min + '–' + s.max + ' ' + (s.unit ?? '') + ' · '
                  : ''
              }}Until restart</span
            >
            <button
              v-if="s.consent === 'confirmed' || s.access === 'volatile'"
              type="submit"
              class="btn btn-tonal"
              :disabled="busy || String(draft[s.id]) === String(live[s.id])"
            >
              Apply
            </button>
            <template v-if="s.access === 'persistent'">
              <button
                type="button"
                class="btn btn-text"
                :disabled="busy"
                @click="change(s, 'revert')"
              >
                Revert
              </button>
              <button
                type="button"
                class="btn btn-tonal"
                :disabled="busy || String(draft[s.id]) !== String(live[s.id])"
                @click="change(s, 'save')"
              >
                Save {{ s.label.toLowerCase() }}
              </button>
            </template>
          </div>
        </template>
        <span v-if="s.help" class="body-small muted">{{ s.help }}</span>
      </form>
    </template>
  </section>
</template>

<style scoped>
.group,
form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  --field-bg: var(--surface-container-low);
}
form + form {
  border-top: 1px solid var(--outline-variant);
  padding-top: 16px;
}
.actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
.actions span {
  margin-right: auto;
}
.channel {
  display: grid;
  grid-template-columns: 74px minmax(0, 1fr) 28px;
  gap: 8px;
  align-items: center;
}
.hue {
  appearance: none;
  height: 12px;
  border-radius: 6px;
  background: linear-gradient(to right, red, yellow, lime, cyan, blue, magenta, red);
}
</style>
