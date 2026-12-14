export interface KeycodeRange {
  define: string
  start: number
  end: number
}

export interface KeycodeSpecEntry {
  code: number
  key: string
  group: string
  label?: string
  aliases?: string[]
}
