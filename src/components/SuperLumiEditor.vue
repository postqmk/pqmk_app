<script setup lang="ts">
import { indentWithTab } from '@codemirror/commands'
import { indentUnit } from '@codemirror/language'
import { lintGutter, setDiagnostics, type Diagnostic as CmDiagnostic } from '@codemirror/lint'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { Diagnostic } from '@/superlumi/compiler'
import { superLumi, superLumiHighlight } from '@/superlumi/language'

const props = defineProps<{
  fileId: string
  source: string
  diagnostics: Diagnostic[]
  /** The file this one was copied from just now (an example being edited): the editor carries on. */
  copiedFrom?: string
}>()
const emit = defineEmits<{
  change: [source: string]
  cursor: [pos: { line: number; column: number }]
}>()

const host = ref<HTMLElement | null>(null)
let view: EditorView | null = null
/** One editor state per file, so each keeps its own undo history. */
const states = new Map<string, EditorState>()

const theme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'transparent',
      color: 'var(--on-surface)',
      fontSize: '13px',
    },
    '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '22px' },
    '.cm-content': { caretColor: 'var(--primary)', padding: '12px 0' },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      color: 'var(--outline)',
      border: 'none',
    },
    '.cm-lineNumbers .cm-gutterElement': { minWidth: '40px', paddingRight: '12px' },
    // Translucent: CodeMirror draws the selection behind the lines, and a solid colour would hide it on the
    // cursor's line
    '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--on-surface) 4%, transparent)' },
    '.cm-activeLineGutter': {
      backgroundColor: 'var(--line-highlight)',
      color: 'var(--on-surface)',
    },
    '&.cm-focused .cm-cursor': { borderLeftColor: 'var(--primary)' },
    // CodeMirror draws the selection itself (and hides the browser's); its own rule for a focused editor is more
    // specific than this one, hence !important
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: 'var(--primary-container) !important',
    },
    '.cm-matchingBracket': { backgroundColor: 'var(--secondary-container)', outline: 'none' },
    '.cm-tooltip': {
      backgroundColor: 'var(--surface-container-high)',
      border: '1px solid var(--outline-variant)',
      color: 'var(--on-surface)',
    },
    '.cm-panels': { backgroundColor: 'var(--surface-container)', color: 'var(--on-surface)' },
    '.cm-searchMatch': { backgroundColor: 'var(--tertiary-container)' },
    '.cm-foldPlaceholder': { backgroundColor: 'var(--surface-container-high)', border: 'none' },
  },
  { dark: true },
)

function createState(source: string): EditorState {
  return EditorState.create({
    doc: source,
    extensions: [
      basicSetup,
      keymap.of([indentWithTab]),
      indentUnit.of('    '),
      superLumi,
      superLumiHighlight,
      lintGutter(),
      theme,
      EditorView.updateListener.of((update) => {
        if (update.docChanged) emit('change', update.state.doc.toString())
        if (update.docChanged || update.selectionSet) {
          const head = update.state.selection.main.head
          const line = update.state.doc.lineAt(head)
          emit('cursor', { line: line.number, column: head - line.from + 1 })
        }
      }),
    ],
  })
}

function toCm(state: EditorState, list: Diagnostic[]): CmDiagnostic[] {
  const doc = state.doc
  const pos = (line: number, column: number) => {
    const l = doc.line(Math.max(1, Math.min(doc.lines, line)))
    return Math.min(l.to, l.from + Math.max(0, column - 1))
  }
  return list.map((d) => {
    const from = pos(d.line, d.column)
    const to = d.endLine
      ? pos(d.endLine, d.endColumn ?? d.column)
      : Math.min(doc.line(Math.min(doc.lines, d.line)).to, from + 1)
    return { from, to: Math.max(from, to), severity: d.severity, message: d.message }
  })
}

onMounted(() => {
  if (!host.value) return
  view = new EditorView({ state: createState(props.source), parent: host.value })
  states.set(props.fileId, view.state)
})

onBeforeUnmount(() => view?.destroy())

watch(
  () => props.fileId,
  (id, old) => {
    if (!view) return
    // Still the same document, now under the copy's id: keep the cursor and undo history
    if (
      old &&
      old === props.copiedFrom &&
      !states.has(id) &&
      view.state.doc.toString() === props.source
    ) {
      states.delete(old)
      states.set(id, view.state)
      return
    }
    if (old) states.set(old, view.state)
    let state = states.get(id)
    if (!state || state.doc.toString() !== props.source) state = createState(props.source)
    view.setState(state)
  },
)

// A source changed from outside (such as a file being replaced)
watch(
  () => props.source,
  (source) => {
    if (view && view.state.doc.toString() !== source)
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source } })
  },
)

watch(
  () => props.diagnostics,
  (list) => {
    if (view) view.dispatch(setDiagnostics(view.state, toCm(view.state, list)))
  },
)

defineExpose({ focus: () => view?.focus() })
</script>

<template>
  <div ref="host" class="editor-host" />
</template>

<style scoped>
.editor-host {
  height: 100%;
  min-height: 0;
}
</style>
