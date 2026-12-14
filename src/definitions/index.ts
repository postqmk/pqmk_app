/**
 * Keyboard definitions: those that come with the app, and VIA definition files the user loaded (kept in this
 * browser's local storage).
 */
import { validateDefinition, vendorProductId, type ViaDefinition } from '@/via/definition'
import r87pro from './royal_kludge_r87pro_tri_mode.json'

const BUNDLED: ViaDefinition[] = [r87pro as unknown as ViaDefinition].map(validateDefinition)

const STORAGE_KEY = 'pqmk.definitions'
/** Devices that use a definition made for other USB IDs, such as a wireless dongle: "vid:pid" -> vendorProductId */
const ALIAS_KEY = 'pqmk.definitionAliases'

function loadAliases(): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ALIAS_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {}
  } catch {
    return {}
  }
}

const aliasKey = (vendorId: number, productId: number) => `${vendorId}:${productId}`

function loadStored(): ViaDefinition[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const list: unknown = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    return list.flatMap((d) => {
      try {
        return [validateDefinition(d)]
      } catch {
        return []
      }
    })
  } catch {
    return []
  }
}

/** Every definition available, loaded files first, so a newer one can replace a bundled one. */
export function allDefinitions(): ViaDefinition[] {
  const stored = loadStored()
  const ids = new Set(stored.map(vendorProductId))
  return [...stored, ...BUNDLED.filter((d) => !ids.has(vendorProductId(d)))]
}

export function findDefinition(vendorId: number, productId: number): ViaDefinition | undefined {
  const id = loadAliases()[aliasKey(vendorId, productId)] ?? ((vendorId << 16) | productId) >>> 0
  return allDefinitions().find((d) => vendorProductId(d) === id)
}

/** Makes a device use a definition, also one made for other USB IDs. */
export function assignDefinition(vendorId: number, productId: number, def: ViaDefinition): void {
  const id = vendorProductId(def)
  if (!BUNDLED.some((d) => vendorProductId(d) === id && d.name === def.name)) storeDefinition(def)
  const aliases = loadAliases()
  const own = ((vendorId << 16) | productId) >>> 0
  if (id === own) delete aliases[aliasKey(vendorId, productId)]
  else aliases[aliasKey(vendorId, productId)] = id
  localStorage.setItem(ALIAS_KEY, JSON.stringify(aliases))
}

export function storeDefinition(def: ViaDefinition): void {
  const id = vendorProductId(def)
  const list = loadStored().filter((d) => vendorProductId(d) !== id)
  list.push(def)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
}

/** Forgets the loaded definition and definition choice for a device; bundled definitions stay. */
export function forgetDefinition(vendorId: number, productId: number): void {
  const aliases = loadAliases()
  const id = aliases[aliasKey(vendorId, productId)] ?? ((vendorId << 16) | productId) >>> 0
  delete aliases[aliasKey(vendorId, productId)]
  localStorage.setItem(ALIAS_KEY, JSON.stringify(aliases))
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(loadStored().filter((d) => vendorProductId(d) !== id)),
  )
}

export function isBundled(def: ViaDefinition): boolean {
  return BUNDLED.some((d) => vendorProductId(d) === vendorProductId(def) && d.name === def.name)
}

export async function readDefinitionFile(file: File): Promise<ViaDefinition> {
  let json: unknown
  try {
    json = JSON.parse(await file.text())
  } catch {
    throw new Error(`${file.name} is not a JSON file`)
  }
  return validateDefinition(json)
}
