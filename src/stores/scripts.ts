import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

import type { Diagnostic } from '@/superlumi/compiler'
import { EXAMPLES } from '@/superlumi/examples'

export interface ScriptFile {
  id: string
  name: string
  source: string
}

/** A script in a tab: one of the user's, or one of the examples, which edits turn into a copy. */
export interface OpenScript extends ScriptFile {
  example: boolean
}

const EXAMPLE_PREFIX = 'example:'

function exampleId(name: string): string {
  return EXAMPLE_PREFIX + name
}

function exampleFor(id: string | null) {
  return id?.startsWith(EXAMPLE_PREFIX) ? EXAMPLES.find((e) => exampleId(e.name) === id) : undefined
}

const STORAGE_KEY = 'pqmk.scripts'

const NEW_SCRIPT = `// SPDX-License-Identifier: GPL-2.0-or-later

type animation

global var time = 0

update {
    time = (time + dt * speed * 0.1) % 360
}

render {
    color hsv(time + x * 3.6, sat, 100)
}
`

function newId(): string {
  return Math.random().toString(36).slice(2, 10)
}

function load(): { files: ScriptFile[]; open: string[]; active: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const data = JSON.parse(raw) as {
        files?: ScriptFile[]
        open?: string[]
        active?: string | null
      }
      if (Array.isArray(data.files))
        return { files: data.files, open: data.open ?? [], active: data.active ?? null }
    }
  } catch {
    // Start over with the example
  }
  // The first time, show the chomper
  const chomper = exampleId('chomper.slumi')
  return { files: [], open: [chomper], active: chomper }
}

/** The scripts being edited, kept in this browser's local storage. */
export const useScriptsStore = defineStore('scripts', () => {
  const initial = load()
  const files = ref<ScriptFile[]>(initial.files)
  const openIds = ref<string[]>(
    initial.open.filter((id) => initial.files.some((f) => f.id === id) || exampleFor(id)),
  )
  const activeId = ref<string | null>(
    initial.active && openIds.value.includes(initial.active) ? initial.active : null,
  )
  /** Problems the compiler found, per file. */
  const diagnostics = ref<Record<string, Diagnostic[]>>({})
  /** Compiled images, per file, while the source is unchanged. */
  const images = ref<Record<string, { source: string; image: Uint8Array }>>({})
  /** Cursor position, for the status bar. */
  const cursor = ref({ line: 1, column: 1 })
  /** For a copy made by editing an example: the example's id, so the editor carries on where it was. */
  const copiedFrom = ref<Record<string, string>>({})

  function find(id: string | null): OpenScript | null {
    const file = files.value.find((f) => f.id === id)
    if (file) return { ...file, example: false }
    const example = exampleFor(id)
    return example && id ? { id, name: example.name, source: example.source, example: true } : null
  }

  const active = computed(() => find(activeId.value))
  const openFiles = computed(() => openIds.value.flatMap((id) => find(id) ?? []))

  watch(
    [files, openIds, activeId],
    () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ files: files.value, open: openIds.value, active: activeId.value }),
      )
    },
    { deep: true },
  )

  function uniqueName(name: string): string {
    if (!files.value.some((f) => f.name === name)) return name
    const m = /^(.*?)(\.[^.]*)?$/.exec(name)
    const base = m?.[1] ?? name
    const ext = m?.[2] ?? ''
    for (let i = 2; ; i++) {
      const candidate = `${base}-${i}${ext}`
      if (!files.value.some((f) => f.name === candidate)) return candidate
    }
  }

  function open(id: string) {
    if (!openIds.value.includes(id)) openIds.value.push(id)
    activeId.value = id
  }

  function close(id: string) {
    const i = openIds.value.indexOf(id)
    if (i < 0) return
    openIds.value.splice(i, 1)
    if (activeId.value === id) activeId.value = openIds.value[Math.max(0, i - 1)] ?? null
  }

  function create(name = 'untitled.slumi', source = NEW_SCRIPT): ScriptFile {
    const file = { id: newId(), name: uniqueName(name), source }
    files.value.push(file)
    open(file.id)
    return file
  }

  function openExample(name: string) {
    open(exampleId(name))
  }

  /** Changes a script's source; the first change to an example makes the user's own copy of it. */
  function update(id: string, source: string) {
    const file = files.value.find((f) => f.id === id)
    if (file) {
      file.source = source
      return
    }
    const example = exampleFor(id)
    if (!example || source === example.source) return
    const copy = { id: newId(), name: uniqueName(example.name), source }
    files.value.push(copy)
    copiedFrom.value[copy.id] = id
    openIds.value = openIds.value.map((o) => (o === id ? copy.id : o))
    if (activeId.value === id) activeId.value = copy.id
    const { [id]: found, ...otherDiagnostics } = diagnostics.value
    diagnostics.value = found ? { ...otherDiagnostics, [copy.id]: found } : otherDiagnostics
  }

  function rename(id: string, name: string) {
    const file = files.value.find((f) => f.id === id)
    const trimmed = name.trim()
    if (file && trimmed && trimmed !== file.name) file.name = uniqueName(trimmed)
  }

  function remove(id: string) {
    close(id)
    files.value = files.value.filter((f) => f.id !== id)
    const { [id]: _d, ...restDiagnostics } = diagnostics.value
    diagnostics.value = restDiagnostics
    const { [id]: _i, ...restImages } = images.value
    images.value = restImages
  }

  return {
    files,
    openIds,
    activeId,
    active,
    openFiles,
    diagnostics,
    images,
    cursor,
    copiedFrom,
    open,
    openExample,
    close,
    create,
    update,
    rename,
    remove,
  }
})
