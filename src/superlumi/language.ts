/**
 * Syntax highlighting for SuperLumi (.slumi) and LumiScript (.lumi), as a CodeMirror stream language. The names
 * follow the firmware's lib/python/qmk/superlumi/parser.py and builtins.py.
 */
import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
  type StreamParser,
} from '@codemirror/language'
import { tags as t } from '@lezer/highlight'

export const KEYWORDS = new Set([
  'type',
  'global',
  'key',
  'var',
  'let',
  'const',
  'if',
  'else',
  'for',
  'in',
  'while',
  'break',
  'continue',
  'return',
  'init',
  'update',
  'render',
  'color',
  'animation',
])

export const INPUTS = new Set([
  'x',
  'y',
  'dt',
  'delta_ms',
  'speed',
  'pressed',
  'press',
  'pressed_percentage',
  'hue',
  'sat',
  'keys',
  'rows',
  'cols',
  'hits',
  'host0',
  'host1',
  'host2',
  'host3',
  'new_hits',
  'center_x',
  'center_y',
  'index',
  'modifier',
])

export const FUNCTIONS = new Set([
  'abs',
  'sin',
  'cos',
  'sqrt',
  'ceil',
  'floor',
  'round',
  'clamp',
  'dist',
  'lerp',
  'min',
  'max',
  'pow',
  'rand',
  'rgb',
  'rgb_raw',
  'hsv',
  'atan2',
  'key_x',
  'key_y',
  'key_pressed',
  'key_at',
  'hit_x',
  'hit_y',
  'hit_age',
  'hit_key',
])

const parser: StreamParser<null> = {
  name: 'superlumi',
  token(stream) {
    if (stream.eatSpace()) return null
    if (stream.match('//')) {
      stream.skipToEnd()
      return 'comment'
    }
    if (stream.match(/^\d+(\.\d+)?/)) return 'number'
    const word = stream.match(/^[A-Za-z_]\w*/)
    if (word) {
      const w = stream.current()
      if (KEYWORDS.has(w)) return 'keyword'
      if (FUNCTIONS.has(w)) return 'function'
      if (INPUTS.has(w)) return 'builtin'
      if (/^[A-Z][A-Z0-9_]*$/.test(w)) return 'constant'
      return 'variable'
    }
    if (stream.match(/^(\.\.|[=!<>]=|&&|\|\||[-+*/%]=?|[<>=!])/)) return 'operator'
    stream.next()
    return 'punctuation'
  },
  languageData: { commentTokens: { line: '//' } },
  tokenTable: {
    function: t.function(t.variableName),
    builtin: t.standard(t.variableName),
    constant: t.constant(t.variableName),
  },
}

export const superLumi = StreamLanguage.define(parser)

/** The design's code colours. */
export const superLumiHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: t.keyword, color: 'var(--tertiary)' },
    { tag: t.number, color: 'var(--code-number)' },
    { tag: t.comment, color: 'var(--outline)', fontStyle: 'italic' },
    { tag: [t.function(t.variableName), t.standard(t.variableName)], color: 'var(--primary)' },
    { tag: t.constant(t.variableName), color: 'var(--code-constant)' },
    { tag: t.variableName, color: 'var(--on-surface)' },
    { tag: [t.operator, t.punctuation], color: 'var(--on-surface-variant)' },
  ]),
)
