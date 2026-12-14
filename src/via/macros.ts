/**
 * Dynamic macros: the firmware's macro buffer holds NUL-terminated send_string() strings. Besides plain text they
 * can tap, press or release a basic keycode (SS_QMK_PREFIX, then 1, 2 or 3 and the keycode) and wait (4, then the
 * milliseconds as digits and a '|').
 */

export type MacroStep =
  | { kind: 'text'; text: string }
  | { kind: 'tap' | 'down' | 'up'; keycode: number }
  | { kind: 'delay'; ms: number }

const PREFIX = 1
const CODES = { tap: 1, down: 2, up: 3 } as const
const DELAY = 4

/** Splits the buffer into its macros: the first `count` NUL-terminated strings. */
export function splitMacroBuffer(buffer: Uint8Array, count: number): Uint8Array[] {
  const macros: Uint8Array[] = []
  let start = 0
  for (let i = 0; i < buffer.length && macros.length < count; i++) {
    if (buffer[i] === 0) {
      macros.push(buffer.slice(start, i))
      start = i + 1
    }
  }
  while (macros.length < count) macros.push(new Uint8Array())
  return macros
}

export function decodeMacro(bytes: Uint8Array): MacroStep[] {
  const steps: MacroStep[] = []
  let text = ''
  const flush = () => {
    if (text) steps.push({ kind: 'text', text })
    text = ''
  }
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!
    if (b !== PREFIX) {
      text += String.fromCharCode(b)
      continue
    }
    flush()
    const code = bytes[++i]
    if (code === CODES.tap || code === CODES.down || code === CODES.up) {
      const kind = code === CODES.tap ? 'tap' : code === CODES.down ? 'down' : 'up'
      steps.push({ kind, keycode: bytes[++i] ?? 0 })
    } else if (code === DELAY) {
      let digits = ''
      while (i + 1 < bytes.length && bytes[i + 1] !== 0x7c)
        digits += String.fromCharCode(bytes[++i]!)
      i++ // the '|'
      steps.push({ kind: 'delay', ms: Number(digits) || 0 })
    }
  }
  flush()
  return steps
}

export class MacroEncodeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MacroEncodeError'
  }
}

export function encodeMacro(steps: MacroStep[]): number[] {
  const out: number[] = []
  for (const step of steps) {
    switch (step.kind) {
      case 'text':
        for (const ch of step.text) {
          const c = ch.charCodeAt(0)
          // send_string() types 7-bit ASCII; NUL ends the macro and 1 starts a command
          if (ch.length !== 1 || c > 0x7f || c < 0x08 || (c > 0x0a && c < 0x20))
            throw new MacroEncodeError(`Macros can only type plain ASCII text, not “${ch}”`)
          out.push(c)
        }
        break
      case 'delay':
        out.push(
          PREFIX,
          DELAY,
          ...[...String(Math.max(0, Math.round(step.ms)))].map((d) => d.charCodeAt(0)),
          0x7c,
        )
        break
      default:
        if (step.keycode < 1 || step.keycode > 0xff)
          throw new MacroEncodeError(
            'Macros can only press basic keycodes (letters, modifiers, ...)',
          )
        out.push(PREFIX, CODES[step.kind], step.keycode)
    }
  }
  return out
}

export function encodeMacroBuffer(macros: MacroStep[][]): Uint8Array {
  return Uint8Array.from(macros.flatMap((m) => [...encodeMacro(m), 0]))
}

/**
 * VIA's text form of a macro, used in saved layouts: text as it is, {KC_A} taps, {+KC_A} presses, {-KC_A}
 * releases, {KC_LCTL,KC_C} presses a chord and releases it in reverse, and {100} waits 100 ms.
 */
export function macroToText(steps: MacroStep[], name: (code: number) => string): string {
  return steps
    .map((s) => {
      switch (s.kind) {
        case 'text':
          return s.text
        case 'delay':
          return `{${s.ms}}`
        case 'tap':
          return `{${name(s.keycode)}}`
        case 'down':
          return `{+${name(s.keycode)}}`
        case 'up':
          return `{-${name(s.keycode)}}`
      }
    })
    .join('')
}

export function macroFromText(text: string, parse: (name: string) => number): MacroStep[] {
  const steps: MacroStep[] = []
  const re = /\{([^}]*)\}/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) steps.push({ kind: 'text', text: text.slice(last, m.index) })
    last = re.lastIndex
    const body = (m[1] ?? '').trim()
    if (/^\d+$/.test(body)) steps.push({ kind: 'delay', ms: Number(body) })
    else if (body.startsWith('+')) steps.push({ kind: 'down', keycode: parse(body.slice(1)) })
    else if (body.startsWith('-')) steps.push({ kind: 'up', keycode: parse(body.slice(1)) })
    else {
      const codes = body.split(',').map((n) => parse(n))
      if (codes.length === 1) steps.push({ kind: 'tap', keycode: codes[0]! })
      else {
        for (const c of codes) steps.push({ kind: 'down', keycode: c })
        for (const c of [...codes].reverse()) steps.push({ kind: 'up', keycode: c })
      }
    }
  }
  if (last < text.length) steps.push({ kind: 'text', text: text.slice(last) })
  return steps
}
