export interface Setting {
  id: number
  name: string
  label: string
  help?: string
  unit?: string
  access: 'read' | 'persistent' | 'volatile'
  consent: 'open' | 'confirmed'
  type: 'bool' | 'u8' | 'i16' | 'u16' | 'u32' | 'hsv' | 'enum'
  choices?: [number, string][]
  min?: number
  max?: number
  step?: number
  visible_if?: { setting: number; op: 'eq' | 'ne' | 'in'; value: number | number[] }
}

const sizes = { bool: 1, u8: 1, i16: 2, u16: 2, enum: 2, u32: 4, hsv: 3 }
export function supported(s: Setting) {
  return (
    Object.hasOwn(sizes, s.type) &&
    ['read', 'persistent', 'volatile'].includes(s.access) &&
    ['open', 'confirmed'].includes(s.consent) &&
    Number.isInteger(s.id) &&
    s.id >= 0 &&
    s.id <= 65535 &&
    (s.type !== 'enum' || Array.isArray(s.choices))
  )
}
export function visible(s: Setting, values: Record<number, number[]>) {
  const rule = s.visible_if
  if (!rule) return true
  const value = values[rule.setting]?.[0]
  if (value === undefined) return false
  if (rule.op === 'in') return Array.isArray(rule.value) && rule.value.includes(value)
  if (typeof rule.value !== 'number') return false
  return rule.op === 'eq' ? value === rule.value : rule.op === 'ne' && value !== rule.value
}

export function decodeValue(s: Setting, bytes: Uint8Array) {
  if (bytes.length !== sizes[s.type]) throw Error('Invalid ' + s.label + ' reply')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (s.type === 'i16') return [view.getInt16(0, true)]
  if (bytes.length === 2) return [view.getUint16(0, true)]
  if (bytes.length === 4) return [view.getUint32(0, true)]
  return [...bytes]
}

export function encodeValue(s: Setting, values: number[]) {
  const n = values[0]!
  if (
    values.length !== (s.type === 'hsv' ? 3 : 1) ||
    !values.every(Number.isInteger) ||
    (s.type === 'bool' && n !== 0 && n !== 1) ||
    (s.type === 'enum' && !s.choices?.some(([id]) => id === n)) ||
    (s.min !== undefined && n < s.min) ||
    (s.max !== undefined && n > s.max) ||
    (s.step !== undefined && (n - (s.min ?? 0)) % s.step !== 0)
  )
    throw Error('Invalid ' + s.label)
  const bytes = new Uint8Array(sizes[s.type])
  const view = new DataView(bytes.buffer)
  if (bytes.length === 2) view.setUint16(0, n, true)
  else if (bytes.length === 4) view.setUint32(0, n, true)
  else bytes.set(values)
  if (decodeValue(s, bytes).some((v, i) => v !== values[i]))
    throw Error('Out of range for ' + s.label)
  return bytes
}
