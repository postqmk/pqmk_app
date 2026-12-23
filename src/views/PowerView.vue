<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import DeviceSwitcher from '@/components/DeviceSwitcher.vue'
import PageHeader from '@/components/PageHeader.vue'
import PqpSettings from '@/components/PqpSettings.vue'
import type { Power } from '@/pqp/session'
import { useConnectionStore } from '@/stores/connection'
import { useToastStore } from '@/stores/toast'

const connection = useConnectionStore()
const toast = useToastStore()
const power = ref<Power>()
const busy = ref(false)
const confirming = ref(false)
const pair = ref(false)
const sink = computed(() => connection.pqp?.doc.keyboard.path === 'royal_kludge/rk87/sink87g_rgb')
const hosts = [
  { id: 2, slot: 0, name: 'USB' },
  ...[0, 1, 2].map((slot) => ({ id: 3, slot, name: 'Bluetooth ' + (slot + 1) })),
  { id: 4, slot: 0, name: '2.4 GHz' },
]
const selected = ref(0)
const target = computed(() => hosts[selected.value]!)
const active = computed(() =>
  hosts.findIndex(
    (h) => h.id === power.value?.host && (h.id !== 3 || h.slot === power.value.profile),
  ),
)
const charge = ['Disconnected', 'Charging', 'Full']
const states = ['Active', 'Sleep', 'Stop', 'Off']
const wake = ['None', 'Matrix', 'Pin', 'Host', 'Explicit request']

async function refresh() {
  if (!connection.pqp || busy.value) return
  busy.value = true
  try {
    power.value = await connection.pqp.power()
    selected.value = Math.max(0, active.value)
  } catch (e) {
    power.value = undefined
    toast.error(e, 'Could not read power status')
  } finally {
    busy.value = false
  }
}
onMounted(refresh)

function choose(pairing: boolean) {
  pair.value = pairing
  confirming.value = true
}
async function switchHost() {
  const session = connection.pqp
  if (!session) return
  busy.value = true
  try {
    const { id, slot } = target.value
    await session.selectHost(id, slot, pair.value)
    if (session !== connection.pqp) return
    const hint = sink.value && id !== 2 ? ' Return to USB with Fn + 5.' : ''
    await connection.disconnect()
    toast.show('Host change requested. Reconnect to continue.' + hint, 'info', 9000)
  } catch (e) {
    if (e instanceof Error && e.message === 'LOCKED')
      toast.error('The keyboard refused this host. Check the physical selector.')
    else toast.error(e, 'Could not change host')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main>
    <PageHeader title="Connection &amp; power">
      <DeviceSwitcher />
      <template #actions
        ><button type="button" class="btn btn-tonal" :disabled="busy" @click="refresh">
          Refresh status
        </button></template
      >
    </PageHeader>
    <div class="grid">
      <section class="card status" aria-live="polite">
        <h2>Battery</h2>
        <template v-if="power">
          <div class="gauge">
            <AppIcon name="power" :size="36" />{{
              power.battery === null ? 'Unavailable' : power.battery + '%'
            }}
          </div>
          <meter
            v-if="power.battery !== null"
            min="0"
            max="100"
            :value="power.battery"
            aria-label="Last battery sample"
          />
          <p class="body-small muted">
            Last reported sample.
            {{
              sink
                ? 'The gauge updates only while wireless is active.'
                : 'The reading may be stale over USB.'
            }}
          </p>
          <dl>
            <dt>Charge state</dt>
            <dd>{{ charge[power.charge] ?? 'Unknown' }}</dd>
            <dt>Power state</dt>
            <dd>{{ states[power.level] ?? 'Unknown' }}</dd>
            <dt>Last wake</dt>
            <dd>{{ wake[power.wake] ?? 'Unknown' }}</dd>
            <dt>Active host</dt>
            <dd>{{ hosts[active]?.name ?? 'Unknown' }}</dd>
            <dt>Bluetooth slot</dt>
            <dd>{{ power.profile < 3 ? power.profile + 1 : 'Unknown' }}</dd>
          </dl>
        </template>
        <p v-else class="muted">{{ busy ? 'Reading status…' : 'Status unavailable' }}</p>
      </section>

      <section v-if="power && connection.pqp?.has('select_host', 'confirmed')" class="card hosts">
        <h2>Host</h2>
        <label
          v-for="(host, index) in hosts"
          :key="host.name"
          :class="{ selected: index === selected }"
        >
          <input v-model="selected" type="radio" name="host" :value="index" :disabled="busy" />
          {{ host.name }}
          <span v-if="active === index" class="body-small">Active</span>
        </label>
        <p class="body-small muted">
          {{
            sink
              ? 'This override lasts until the next switch change or restart. Use Fn + 5 to return to USB for configuration.'
              : 'The keyboard’s physical selector can block a change.'
          }}
        </p>
        <p v-if="connection.pendingEdits" class="body-small">
          Save or discard your pending edits before changing host.
        </p>
        <div class="actions">
          <button
            v-if="target.id !== 2"
            class="btn btn-outlined"
            :disabled="busy || connection.pendingEdits"
            @click="choose(true)"
          >
            Pair…
          </button>
          <button
            class="btn btn-filled"
            :disabled="busy || connection.pendingEdits || active === selected"
            @click="choose(false)"
          >
            Switch host
          </button>
        </div>
      </section>
      <PqpSettings v-if="connection.pqp?.sub(5)" :sub="connection.pqp.sub(5)!" />
    </div>
    <ConfirmDialog
      v-model="confirming"
      :title="(pair ? 'Pair ' : 'Switch to ') + target.name + '?'"
      :danger="pair"
      :confirm-label="pair ? 'Start pairing' : 'Switch host'"
      @confirm="switchHost"
    >
      <p v-if="pair">Pairing can replace the existing bond for {{ target.name }}.</p>
      Confirm on the keyboard. This closes the configuration session. Reconnect to continue.
    </ConfirmDialog>
  </main>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr));
  align-items: start;
  gap: 16px;
  margin-top: 16px;
}
.status,
.hosts {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.gauge,
.actions,
.hosts label {
  display: flex;
  align-items: center;
  gap: 12px;
}
.gauge {
  font-size: clamp(24px, 3vw, 40px);
  color: var(--primary);
}
meter {
  width: 100%;
  height: 14px;
}
meter::-webkit-meter-optimum-value {
  background: var(--primary);
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 14px;
  margin-bottom: 0;
  font-size: 14px;
}
dd {
  text-align: right;
  color: var(--on-surface-variant);
  margin: 0;
}
.hosts label {
  padding: 10px 14px;
  cursor: pointer;
  border-radius: 20px;
  background: var(--surface-container-low);
}
.hosts .selected {
  background: var(--secondary-container);
  color: var(--on-secondary-container);
}
.hosts span {
  margin-left: auto;
}
.actions {
  justify-content: flex-end;
}
p {
  margin: 0;
}
</style>
