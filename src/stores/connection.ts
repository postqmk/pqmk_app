import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'

import { assignDefinition, findDefinition } from '@/definitions'
import {
  RAW_HID_USAGE,
  RAW_HID_USAGE_PAGE,
  TimeoutError,
  WebHidTransport,
  type DeviceTransport,
  isRawHidInterface,
  isWebHidSupported,
} from '@/hid/transport'
import { Session, type Progress } from '@/pqp/session'
import { editorDefinition } from '@/pqp/description'
import { SuperLumiClient } from '@/superlumi/protocol'
import { buildLayout, type ViaDefinition } from '@/via/definition'
import { resolveMenus } from '@/via/menus'
import { ViaClient, ViaUnhandledError } from '@/via/protocol'
import { useKeymapStore } from './keymap'
import { useLightingStore } from './lighting'
import { useMacrosStore } from './macros'
import { useSuperLumiStore } from './superlumi'

/** VIA protocol 12 introduced the keycode values this app uses. */
export const MIN_VIA_PROTOCOL = 12

export type ConnectionStatus =
  'idle' | 'connecting' | 'no-definition' | 'loading' | 'ready' | 'error'

export function deviceLabel(device: HIDDevice): string {
  return device.productName || `${hex4(device.vendorId)}:${hex4(device.productId)}`
}

export function hex4(n: number): string {
  return n.toString(16).padStart(4, '0')
}

/** The keyboard the app talks to, and the definition that describes it. */
export const useConnectionStore = defineStore('connection', () => {
  const supported = isWebHidSupported()
  /** Raw HID interfaces this site may open. */
  const devices = shallowRef<HIDDevice[]>([])
  const device = shallowRef<HIDDevice | null>(null)
  const status = ref<ConnectionStatus>('idle')
  const error = ref<string | null>(null)
  const pqp = shallowRef<Session | null>(null)
  const progress = ref<Progress>(null)
  const via = shallowRef<ViaClient | null>(null)
  const superlumi = shallowRef<SuperLumiClient | Session | null>(null)
  const viaDefinition = shallowRef<ViaDefinition | null>(null)
  const definition = computed(() =>
    pqp.value && device.value ? editorDefinition(pqp.value.doc, device.value) : viaDefinition.value,
  )
  const protocolVersion = ref(0)
  const firmwareVersion = ref<number | null>(null)
  const keycodesVersion = ref<number | null>(null)
  let transport: DeviceTransport | null = null

  const layout = computed(
    () => pqp.value?.layout ?? (viaDefinition.value ? buildLayout(viaDefinition.value) : null),
  )
  const menus = computed(() => resolveMenus(viaDefinition.value?.menus))
  const ready = computed(() => status.value === 'ready')

  async function refreshDevices() {
    if (!supported) return
    const all = await navigator.hid.getDevices()
    devices.value = all.filter(isRawHidInterface)
  }

  let initialised = false
  async function init() {
    if (!supported || initialised) return
    initialised = true
    navigator.hid.addEventListener('connect', () => void refreshDevices())
    navigator.hid.addEventListener('disconnect', (event) => {
      void refreshDevices()
      if (event.device === device.value) lost()
    })
    await refreshDevices()
    // Pick up where we left off: one keyboard this site may already open
    if (devices.value.length === 1 && devices.value[0]) await connect(devices.value[0])
  }

  async function request() {
    const picked = await navigator.hid.requestDevice({
      filters: [{ usagePage: RAW_HID_USAGE_PAGE, usage: RAW_HID_USAGE }],
    })
    await refreshDevices()
    const raw = picked.find(isRawHidInterface)
    if (raw) await connect(raw)
  }

  function resetState() {
    pqp.value = null
    progress.value = null
    via.value = null
    superlumi.value = null
    viaDefinition.value = null
    protocolVersion.value = 0
    firmwareVersion.value = null
    keycodesVersion.value = null
    useKeymapStore().reset()
    useLightingStore().reset()
    useMacrosStore().reset()
    useSuperLumiStore().resetDevice()
  }

  function lost() {
    void transport?.close().catch(() => undefined)
    transport = null
    device.value = null
    resetState()
    status.value = 'error'
    error.value = 'The keyboard was disconnected.'
  }

  const pendingEdits = computed(
    (): boolean => !!pqp.value && (useKeymapStore().dirty || useMacrosStore().dirty),
  )
  function confirmDiscard(): boolean {
    return (
      !pendingEdits.value || window.confirm('Disconnect and discard unsaved keymap or macro edits?')
    )
  }

  async function disconnect() {
    // Lighting changes waiting for their save still go to the keyboard
    if (transport && via.value)
      await useLightingStore()
        .save()
        .catch(() => undefined)
    const t = transport
    transport = null
    device.value = null
    resetState()
    status.value = 'idle'
    error.value = null
    await t?.close().catch(() => undefined)
  }

  /** Connects to a keyboard; `through` replaces WebHID, for the development simulator. */
  async function connect(target: HIDDevice, through?: DeviceTransport) {
    if (!confirmDiscard()) return
    await disconnect()
    status.value = 'connecting'
    device.value = target
    let current: DeviceTransport | null = null
    const active = () => transport === current
    try {
      current = through ?? new WebHidTransport(target)
      transport = current
      await current.open()
      if (!active()) return
      const session = await Session.connect(
        current,
        (p) => {
          if (active()) progress.value = p
        },
        active,
      )
      if (!active()) return
      if (session) {
        status.value = 'loading'
        pqp.value = session
        if (session.has('script_info') && session.writable(4, 0)) superlumi.value = session
        await loadEditors()
        return
      }
      via.value = new ViaClient(transport)
      superlumi.value = new SuperLumiClient(transport)
      try {
        const version = await via.value.getProtocolVersion()
        if (!active()) return
        protocolVersion.value = version
      } catch (e) {
        if (e instanceof TimeoutError)
          throw new Error(`${deviceLabel(target)} doesn’t answer PQP or VIA commands`)
        throw e
      }
      if (protocolVersion.value < MIN_VIA_PROTOCOL)
        throw new Error(
          `${deviceLabel(target)} speaks VIA protocol ${protocolVersion.value}; this app needs ${MIN_VIA_PROTOCOL} or newer`,
        )
      const def = findDefinition(target.vendorId, target.productId)
      if (!def) {
        status.value = 'no-definition'
        return
      }
      await load(def)
    } catch (e) {
      if (!active()) return
      const t = transport
      transport = null
      resetState()
      status.value = 'error'
      error.value = e instanceof Error ? e.message : String(e)
      await t?.close().catch(() => undefined)
    }
  }

  /** Uses a definition for the connected keyboard (remembered for next time) and loads the keyboard with it. */
  async function useDefinition(def: ViaDefinition) {
    const target = device.value
    if (!target || !via.value) return
    assignDefinition(target.vendorId, target.productId, def)
    try {
      await load(def)
    } catch (e) {
      status.value = 'error'
      error.value = e instanceof Error ? e.message : String(e)
    }
  }

  async function optional<T>(read: () => Promise<T>): Promise<T | null> {
    try {
      return await read()
    } catch (e) {
      if (e instanceof ViaUnhandledError) return null
      throw e
    }
  }

  async function load(def: ViaDefinition) {
    const client = via.value
    if (!client) return
    status.value = 'loading'
    viaDefinition.value = def
    firmwareVersion.value = await optional(() => client.getFirmwareVersion())
    keycodesVersion.value = await optional(() => client.getKeycodesVersion())
    await loadEditors()
  }

  async function loadEditors() {
    const current = transport
    await useKeymapStore().load()
    if (transport !== current) return
    await useMacrosStore().loadCount()
    if (transport !== current) return
    await useSuperLumiStore().probe()
    if (transport !== current) return
    status.value = 'ready'
    error.value = null
  }

  async function identify() {
    await via.value?.setDeviceIndication(0)
  }

  return {
    supported,
    devices,
    device,
    status,
    error,
    pqp,
    progress,
    via,
    superlumi,
    definition,
    viaDefinition,
    layout,
    menus,
    ready,
    protocolVersion,
    firmwareVersion,
    keycodesVersion,
    init,
    request,
    connect,
    disconnect,
    pendingEdits,
    confirmDiscard,
    useDefinition,
    identify,
  }
})
