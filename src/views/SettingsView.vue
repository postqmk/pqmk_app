<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import PqpSettings from '@/components/PqpSettings.vue'
import DeviceSwitcher from '@/components/DeviceSwitcher.vue'
import PageHeader from '@/components/PageHeader.vue'
import ThemePicker from '@/components/ThemePicker.vue'
import { forgetDefinition, isBundled, readDefinitionFile } from '@/definitions'
import { KEYCODES_VERSION, KEYCODES_VERSION_BCD } from '@/keycodes'
import { ProjectLinks } from '@/showcase'
import { deviceLabel, hex4, useConnectionStore } from '@/stores/connection'
import { useKeymapStore } from '@/stores/keymap'
import { useSuperLumiStore } from '@/stores/superlumi'
import { useToastStore } from '@/stores/toast'
import { pickFile } from '@/util/files'

const connection = useConnectionStore()
const keymap = useKeymapStore()
const superlumi = useSuperLumiStore()
const toast = useToastStore()
const router = useRouter()

const confirmReset = ref(false)

function bcd(v: number): string {
  return `${(v >>> 24) & 0xff}.${(v >>> 16) & 0xff}.${v & 0xffff}`
}

const rows = computed(() => {
  const d = connection.device
  if (!d) return []
  const list: [string, string][] = [
    ['Keyboard', deviceLabel(d)],
    ['USB IDs', `${hex4(d.vendorId)}:${hex4(d.productId)}`],
    connection.pqp
      ? ['PQP Core', connection.pqp.sub(0)!.version.join('.')]
      : ['VIA protocol', String(connection.protocolVersion)],
  ]
  if (connection.pqp) {
    const doc = connection.pqp.doc
    list.push(['Board', doc.keyboard.path], ['Keycodes', doc.keymap.version])
    if (doc.confirm_legends?.length) list.push(['Confirm keys', doc.confirm_legends.join(' + ')])
  }
  if (connection.firmwareVersion !== null)
    list.push(['Firmware version (VIA)', `0x${connection.firmwareVersion.toString(16)}`])
  if (connection.keycodesVersion !== null) list.push(['Keycodes', bcd(connection.keycodesVersion)])
  list.push(['Layers', String(keymap.layerCount)])
  list.push([
    'SuperLumi',
    superlumi.supported
      ? connection.pqp
        ? `PQP · bytecode ${superlumi.info?.bytecode}`
        : `protocol ${superlumi.info?.protocol}`
      : (superlumi.unusable ?? 'not supported'),
  ])
  return list
})

const keycodesMismatch = computed(() =>
  connection.pqp
    ? connection.pqp.doc.keymap.version !== KEYCODES_VERSION
    : connection.keycodesVersion !== null && connection.keycodesVersion !== KEYCODES_VERSION_BCD,
)
const bundled = computed(() =>
  connection.viaDefinition ? isBundled(connection.viaDefinition) : false,
)

async function identify() {
  try {
    await connection.identify()
  } catch (e) {
    toast.error(e)
  }
}

async function replaceDefinition() {
  const file = await pickFile('.json,application/json')
  if (!file) return
  try {
    await connection.useDefinition(await readDefinitionFile(file))
    toast.show('Definition loaded')
  } catch (e) {
    toast.error(e, 'Could not use the definition')
  }
}

async function forget() {
  const d = connection.device
  if (!d) return
  forgetDefinition(d.vendorId, d.productId)
  await connection.connect(d)
  if (connection.status !== 'ready') await router.push('/')
}

async function resetKeymap() {
  try {
    await keymap.resetToDefaults()
    toast.show('Keymap reset to the firmware’s')
  } catch (e) {
    toast.error(e)
  }
}

async function disconnect() {
  if (!connection.confirmDiscard()) return
  await connection.disconnect()
  await router.push('/')
}
</script>

<template>
  <main class="page">
    <PageHeader title="Settings">
      <DeviceSwitcher v-if="connection.ready" />
      <template v-if="connection.ready" #actions>
        <button v-if="connection.via" type="button" class="btn btn-outlined" @click="identify">
          Flash lights
        </button>
        <button type="button" class="btn btn-tonal" @click="disconnect">Disconnect</button>
      </template>
    </PageHeader>

    <section class="card appearance" aria-labelledby="theme-title">
      <div class="title-row">
        <h2 id="theme-title">Theme</h2>
        <span class="body-small"
          >Applies to every screen right away, and is remembered in this browser</span
        >
      </div>
      <ThemePicker />
    </section>

    <div v-if="connection.ready" class="grid">
      <section class="card info">
        <h2>Keyboard</h2>
        <dl>
          <template v-for="[name, value] in rows" :key="name">
            <dt>{{ name }}</dt>
            <dd>{{ value }}</dd>
          </template>
        </dl>
        <p v-if="keycodesMismatch" class="body-small warn">
          The firmware uses keycodes
          {{ connection.pqp?.doc.keymap.version ?? bcd(connection.keycodesVersion ?? 0) }}; this app
          knows {{ KEYCODES_VERSION }}. Newer keycodes show as numbers.
        </p>
      </section>

      <section class="card info">
        <h2>Definition</h2>
        <dl v-if="connection.definition">
          <dt>Name</dt>
          <dd>{{ connection.definition.name }}</dd>
          <dt>Matrix</dt>
          <dd>{{ connection.definition.matrix.rows }} × {{ connection.definition.matrix.cols }}</dd>
          <dt>Source</dt>
          <dd>
            {{
              connection.pqp
                ? 'Read from keyboard'
                : bundled
                  ? 'Comes with the app'
                  : 'Loaded in this browser'
            }}
          </dd>
        </dl>
        <template v-if="connection.via">
          <p class="body-small">
            The definition describes the keyboard’s layout and settings menus, in VIA’s v3 format.
            Load a newer one if the keyboard’s firmware changed.
          </p>
          <div class="actions">
            <button type="button" class="btn btn-outlined" @click="replaceDefinition">
              Load definition…
            </button>
            <button v-if="!bundled" type="button" class="btn btn-text" @click="forget">
              Forget
            </button>
          </div>
        </template>
      </section>
      <PqpSettings
        v-for="sub in connection.pqp?.doc.subsystems.filter(
          (s) => s.version[0] === 1 && s.settings?.length && ![3, 5].includes(s.id),
        )"
        :key="sub.id"
        :sub="sub"
      />
      <section
        v-if="connection.via || connection.pqp?.has('reset_map', 'confirmed')"
        class="card info"
      >
        <h2>Keymap</h2>
        <p class="body-small">
          Put back the keymap the firmware was built with, on every layer. Macros and lighting stay
          as they are.
        </p>
        <div class="actions">
          <button
            type="button"
            class="btn btn-danger"
            :disabled="keymap.dirty || keymap.busy"
            @click="confirmReset = true"
          >
            Reset keymap
          </button>
        </div>
      </section>
    </div>

    <ConfirmDialog
      v-model="confirmReset"
      title="Reset keymap?"
      confirm-label="Reset"
      danger
      @confirm="resetKeymap"
    >
      Every layer goes back to the firmware’s default keymap. Export your layout first to keep it.
    </ConfirmDialog>
    <ProjectLinks />
  </main>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
  gap: 16px;
  align-items: start;
}

.info {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.appearance {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 12px;
}

.title-row .body-small {
  color: var(--on-surface-variant);
}

dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 10px 16px;
  margin: 0;
  font-size: 14px;
}

dt {
  color: var(--on-surface);
}

dd {
  margin: 0;
  text-align: right;
  color: var(--on-surface-variant);
}

p {
  margin: 0;
}

.warn {
  color: var(--warning);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
