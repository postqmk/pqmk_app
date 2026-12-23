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
