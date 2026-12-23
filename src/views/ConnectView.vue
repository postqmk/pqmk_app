<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import AppIcon from '@/components/AppIcon.vue'
import PqmkLogo from '@/components/PqmkLogo.vue'
import { allDefinitions, readDefinitionFile } from '@/definitions'
import { ProjectLinks } from '@/showcase'
import { deviceLabel, hex4, useConnectionStore } from '@/stores/connection'
import { useToastStore } from '@/stores/toast'
import { vendorProductId } from '@/via/definition'
import { pickFile } from '@/util/files'

const connection = useConnectionStore()
const toast = useToastStore()
const router = useRouter()

const busy = computed(() => connection.status === 'connecting' || connection.status === 'loading')
const known = computed(() => (connection.status === 'no-definition' ? allDefinitions() : []))
const chosen = ref('')

// In development, ?simulate=<page> connects the simulator and opens that page
const query = new URLSearchParams(location.search)
const simulatePage = import.meta.env.DEV ? query.get('simulate') : null
const simulatePqp = simulatePage === 'pqp' || query.get('protocol') === 'pqp'
const destination = simulatePage === 'pqp' ? 'keymap' : simulatePage || 'keymap'

// Once a keyboard is ready, go to its keymap
watch(
  () => connection.status,
  (status, before) => {
    if (status === 'ready' && before !== 'ready') void router.push(`/${destination}`)
  },
)

async function connect() {
  try {
    await connection.request()
  } catch (e) {
    // Closing the browser's chooser isn't an error
    if (e instanceof DOMException && e.name === 'NotFoundError') return
    toast.error(e)
  }
}

const dev = import.meta.env.DEV

async function simulate() {
  if (!import.meta.env.DEV) return
  const { SimulatedKeyboard, SIMULATED_DEVICE } = await import('@/dev/simulator')
  if (simulatePqp) {
    const { PqpSimulator } = await import('@/dev/pqpSimulator')
    await connection.connect(SIMULATED_DEVICE, new PqpSimulator())
  } else await connection.connect(SIMULATED_DEVICE, new SimulatedKeyboard())
}

onMounted(() => {
  if (simulatePage !== null) void simulate()
})

async function connectTo(device: HIDDevice) {
  await connection.connect(device)
}

async function loadDefinition() {
  const file = await pickFile('.json,application/json')
  if (!file) return
  try {
    await connection.useDefinition(await readDefinitionFile(file))
  } catch (e) {
    toast.error(e, 'Could not use the definition')
  }
}

async function useKnown() {
  const def = known.value.find((d) => String(vendorProductId(d)) === chosen.value)
  if (def) await connection.useDefinition(def)
}
</script>

<template>
  <main class="connect">
    <div class="hero">
      <div class="lockup">
        <PqmkLogo :size="96" class="mark" />
        <span class="wordmark">pqmk</span>
      </div>
      <span class="tagline">No lattices were harmed.</span>
    </div>

    <section v-if="!connection.supported" class="card panel">
      <h2>This browser can’t reach keyboards</h2>
      <p class="muted">
        PQMK talks to your keyboard over WebHID, which Chrome, Edge, Opera and other Chromium-based
        browsers have, on desktop. Open this page in one of them. You can still
        <RouterLink to="/scripts">edit lighting scripts</RouterLink> here.
      </p>
      <button v-if="dev" type="button" class="btn btn-text" @click="simulate">
        Use the simulator
      </button>
    </section>

    <section
      v-else-if="connection.status === 'no-definition' && connection.device"
      class="card panel"
    >
      <div class="overline">
        {{ deviceLabel(connection.device) }} · {{ hex4(connection.device.vendorId) }}:{{
          hex4(connection.device.productId)
        }}
      </div>
      <h2>Which keyboard is this?</h2>
      <p class="muted">
        The app has no layout for these USB IDs. Load the keyboard’s VIA definition (the v3 JSON
        file next to its VIA keymap), or, for a wireless dongle, pick the keyboard it belongs to.
        The app remembers your choice in this browser.
      </p>
      <div class="actions">
        <button type="button" class="btn btn-filled" @click="loadDefinition">
          <AppIcon name="file" :size="18" />Load definition…
        </button>
      </div>
      <form v-if="known.length" class="known" @submit.prevent="useKnown">
        <div class="field">
          <label for="known">Known keyboard</label>
          <select id="known" v-model="chosen">
            <option value="" disabled>Choose…</option>
            <option v-for="d in known" :key="d.name" :value="String(vendorProductId(d))">
              {{ d.name }}
            </option>
          </select>
        </div>
        <button type="submit" class="btn btn-tonal" :disabled="!chosen">Use</button>
      </form>
      <button
        type="button"
        class="btn btn-text"
        @click="connection.confirmDiscard() && connection.disconnect()"
      >
        Cancel
      </button>
    </section>

    <section v-else class="card panel">
      <template v-if="busy">
        <h2>{{ connection.status === 'loading' ? 'Reading the keyboard…' : 'Connecting…' }}</h2>
        <div class="progress"><span /></div>
      </template>
      <template v-else-if="connection.ready && connection.device">
        <h2>{{ deviceLabel(connection.device) }} is connected</h2>
        <div class="actions">
          <RouterLink to="/keymap" class="btn btn-filled">Open keymap</RouterLink>
          <button
            type="button"
            class="btn btn-text"
            @click="connection.confirmDiscard() && connection.disconnect()"
          >
            Disconnect
          </button>
        </div>
      </template>
      <template v-else>
        <h2>Connect a keyboard</h2>
        <p class="muted">
          Connect a keyboard by USB or a compatible 2.4 GHz dongle. The configurator detects PQP and
          VIA automatically. Bluetooth has no configuration channel.
        </p>
        <p v-if="connection.error" class="error" role="alert">
          <AppIcon name="alert" :size="18" />{{ connection.error }}
        </p>
        <div class="actions">
          <button
            type="button"
            class="btn btn-filled"
            :disabled="!connection.supported"
            @click="connect"
          >
            <AppIcon name="usb" :size="18" />Connect keyboard
          </button>
          <button v-if="dev" type="button" class="btn btn-text" @click="simulate">
            Use the simulator
          </button>
        </div>
        <div v-if="connection.devices.length" class="devices">
          <div class="overline">Allowed on this site</div>
          <button
            v-for="(device, i) in connection.devices"
            :key="i"
            type="button"
            class="device"
            @click="connectTo(device)"
          >
            <span class="icon"><AppIcon name="keymap" :size="22" /></span>
            <span class="name">
              <span>{{ deviceLabel(device) }}</span>
              <span class="mono muted"
                >{{ hex4(device.vendorId) }}:{{ hex4(device.productId) }}</span
              >
            </span>
            <span class="btn btn-text">Connect</span>
          </button>
        </div>
      </template>
    </section>
    <ProjectLinks />
  </main>
</template>

<style scoped>
.connect {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 32px;
  padding-top: 48px;
}

.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
}

.lockup {
  display: flex;
  align-items: center;
  gap: 24px;
}

.mark {
  color: var(--primary);
}

.wordmark {
  font-family: 'Space Grotesk', var(--font);
  font-size: 68px;
  line-height: 72px;
  font-weight: 600;
}

.tagline {
  font-size: 18px;
  letter-spacing: 0.5px;
  color: var(--on-surface-variant);
}

.panel {
  width: min(560px, 100%);
  display: flex;
  flex-direction: column;
  gap: 16px;
  --field-bg: var(--surface-container-low);
}

.panel p {
  margin: 0;
  font-size: 14px;
  line-height: 20px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.error {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--error);
}

.known {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px;
  align-items: center;
}

.devices {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-top: 1px solid var(--outline-variant);
  padding-top: 16px;
}

.device {
  display: flex;
  align-items: center;
  gap: 12px;
  border: 1px solid var(--outline-variant);
  border-radius: 16px;
  background: var(--surface-container);
  padding: 8px 8px 8px 12px;
  text-align: left;
}

.device:hover {
  border-color: var(--outline);
}

.icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--surface-container-high);
  color: var(--on-surface-variant);
  display: flex;
  align-items: center;
  justify-content: center;
}

.name {
  flex: 1;
  display: flex;
  flex-direction: column;
  font-size: 16px;
  font-weight: 500;
}

.name .mono {
  font-size: 12px;
  font-weight: 400;
}

.progress {
  height: 4px;
  border-radius: 2px;
  background: var(--outline-variant);
  overflow: hidden;
}

.progress span {
  display: block;
  width: 30%;
  height: 100%;
  background: var(--primary);
  animation: slide 1.2s ease-in-out infinite;
}

@media (max-width: 720px) {
  .connect:has(.projects) {
    padding-top: 20px;
    gap: 20px;
  }
}

@keyframes slide {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(340%);
  }
}
</style>
