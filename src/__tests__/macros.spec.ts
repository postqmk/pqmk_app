import { describe, expect, it } from 'vitest'

import { keycodeToString, parseKeycode } from '@/keycodes'
import {
  decodeMacro,
  encodeMacro,
  encodeMacroBuffer,
  macroFromText,
  macroToText,
  splitMacroBuffer,
  type MacroStep,
} from '@/via/macros'

const steps: MacroStep[] = [
  { kind: 'text', text: 'Hi!' },
  { kind: 'down', keycode: 0xe0 },
  { kind: 'tap', keycode: 0x06 },
  { kind: 'up', keycode: 0xe0 },
  { kind: 'delay', ms: 250 },
  { kind: 'text', text: '\n' },
]

describe('macros', () => {
  it('encode as send_string() does', () => {
    expect(encodeMacro(steps)).toEqual([
      ...'Hi!'.split('').map((c) => c.charCodeAt(0)),
      1,
      2,
      0xe0,
      1,
      1,
      0x06,
      1,
      3,
      0xe0,
      1,
      4,
      0x32,
      0x35,
      0x30,
      0x7c,
      0x0a,
    ])
  })

  it('decode back', () => {
    expect(decodeMacro(Uint8Array.from(encodeMacro(steps)))).toEqual(steps)
  })

  it('split the buffer at NULs', () => {
    const buffer = new Uint8Array(32)
    buffer.set(
      encodeMacroBuffer([[{ kind: 'text', text: 'a' }], [], [{ kind: 'text', text: 'b' }]]),
    )
    expect(splitMacroBuffer(buffer, 4).map((m) => decodeMacro(m))).toEqual([
      [{ kind: 'text', text: 'a' }],
      [],
      [{ kind: 'text', text: 'b' }],
      [],
    ])
  })

  it('refuse what send_string() can’t type', () => {
    expect(() => encodeMacro([{ kind: 'text', text: 'é' }])).toThrow(/ASCII/)
    expect(() => encodeMacro([{ kind: 'tap', keycode: 0x5221 }])).toThrow(/basic/)
  })

  it('convert to and from VIA’s text form', () => {
    const text = macroToText(steps, (c) => keycodeToString(c))
    expect(text).toBe('Hi!{+KC_LCTL}{KC_C}{-KC_LCTL}{250}\n')
    expect(macroFromText(text, (n) => parseKeycode(n))).toEqual(steps)
    expect(macroFromText('{KC_LCTL,KC_V}', (n) => parseKeycode(n))).toEqual([
      { kind: 'down', keycode: 0xe0 },
      { kind: 'down', keycode: 0x19 },
      { kind: 'up', keycode: 0x19 },
      { kind: 'up', keycode: 0xe0 },
    ])
  })
})
