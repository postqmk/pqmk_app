<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import M3Switch from '@/components/M3Switch.vue'
import PageHeader from '@/components/PageHeader.vue'
import SuperLumiEditor from '@/components/SuperLumiEditor.vue'
import { getCompiler } from '@/superlumi/compiler'
import { EXAMPLES } from '@/superlumi/examples'
import { ConfirmMode } from '@/superlumi/protocol'
import { useConnectionStore } from '@/stores/connection'
import { useScriptsStore } from '@/stores/scripts'
import { useSuperLumiStore } from '@/stores/superlumi'
import { useToastStore } from '@/stores/toast'
import ResizeHandle from '@/components/ResizeHandle.vue'
import { downloadText, pickFile } from '@/util/files'

const connection = useConnectionStore()
const scripts = useScriptsStore()
const superlumi = useSuperLumiStore()
const toast = useToastStore()

const compiler = getCompiler()
const tab = ref<'problems' | 'console'>('console')
const keep = ref(false)
const showExamples = ref(false)
const renaming = ref<string | null>(null)
const renameText = ref('')
const confirmDelete = ref<string | null>(null)
const confirmErase = ref(false)

/** The file list's width, when it was resized (side by side only); kept in the browser. */
const FILES_WIDTH_KEY = 'pqmk.scriptsFilesWidth'
const filesWidth = ref<number | null>(Number(localStorage.getItem(FILES_WIDTH_KEY)) || null)
watch(filesWidth, (width) => {
  if (width === null) localStorage.removeItem(FILES_WIDTH_KEY)
  else localStorage.setItem(FILES_WIDTH_KEY, String(width))
})

const active = computed(() => scripts.active)
const problems = computed(() => (active.value ? (scripts.diagnostics[active.value.id] ?? []) : []))
const errors = computed(() => problems.value.filter((d) => d.severity === 'error').length)
const warnings = computed(() => problems.value.length - errors.value)
const compiled = computed(() => {
  const file = active.value
  const entry = file ? scripts.images[file.id] : undefined
  return entry && file && entry.source === file.source ? entry.image : null
})
const scriptType = computed(
  () => /^\s*type\s+(\w+)/m.exec(active.value?.source ?? '')?.[1] ?? 'animation',
)
const language = computed(() => (active.value?.name.endsWith('.lumi') ? 'LumiScript' : 'SuperLumi'))
const info = computed(() => superlumi.info)
const canRun = computed(() => connection.ready && superlumi.supported === true)
const uploading = computed(() => superlumi.uploadState !== 'idle')

const status = computed(() => {
  if (!compiler) return 'No compiler in this build'
  if (compiled.value) return `Compiled · ${compiled.value.length} bytes`
  return 'Not compiled'
})

const storageLabel = computed(() => {
  const max = info.value?.maxImage
  const size = compiled.value?.length
  if (size !== undefined && max) return `${size} / ${max} bytes`
  if (max) return `Up to ${max} bytes`
  return null
})

const confirmText = computed(() => {
  switch (info.value?.confirm) {
    case ConfirmMode.None:
      return 'Run straight away'
    case ConfirmMode.Key:
      return 'Confirmed with a key'
    case ConfirmMode.Keys:
      return 'Confirmed with two keys'
    case ConfirmMode.Locked:
      return 'Refused (no confirm key)'
    default:
      return '—'
  }
})

async function compile(): Promise<Uint8Array | null> {
  const file = active.value
  if (!file || !compiler) return null
  try {
    const result = await compiler.compile(file.source, { filename: file.name, range: 100 })
    scripts.diagnostics[file.id] = result.diagnostics
    if (result.image) {
      scripts.images[file.id] = { source: file.source, image: result.image }
      superlumi.write('compile', `${file.name} → ${result.image.length} bytes of bytecode`)
      return result.image
    }
    superlumi.write(
      'error',
      `${file.name}: ${result.diagnostics.filter((d) => d.severity === 'error').length} errors`,
    )
    tab.value = 'problems'
    return null
  } catch (e) {
    toast.error(e, 'Compiling failed')
    return null
  }
}

async function upload(image: Uint8Array, name: string) {
  tab.value = 'console'
  try {
    await superlumi.upload(image, name, keep.value)
    toast.show(`${name} is running`)
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) toast.error(e, 'Upload failed')
  }
}

async function compileAndUpload() {
  const file = active.value
  if (!file) return
  const image = compiled.value ?? (await compile())
  if (image) await upload(image, file.name)
}

async function uploadCompiledFile() {
  const file = await pickFile('.slb')
  if (!file) return
  await upload(new Uint8Array(await file.arrayBuffer()), file.name)
}

async function erase() {
  try {
    await superlumi.erase()
  } catch (e) {
    toast.error(e)
  }
}

async function importScript() {
  const file = await pickFile('.slumi,.lumi,text/plain')
  if (!file) return
  scripts.create(file.name, await file.text())
}

function startRename(id: string, name: string) {
  renaming.value = id
  renameText.value = name
}

function finishRename() {
  if (renaming.value) scripts.rename(renaming.value, renameText.value)
  renaming.value = null
}

function download() {
  if (active.value) downloadText(active.value.name, active.value.source)
}

const deleteName = computed(
  () => scripts.files.find((f) => f.id === confirmDelete.value)?.name ?? '',
)
</script>

<template>
  <main class="page">
    <PageHeader title="Scripts">
      <span v-if="storageLabel" class="chip">
        Size
        <span class="meter">
          <span
            :style="{
              width: `${Math.min(100, ((compiled?.length ?? 0) / (info?.maxImage || 1)) * 100)}%`,
            }"
          />
        </span>
        {{ storageLabel }}
      </span>
      <template #actions>
        <button
          type="button"
          class="btn btn-text"
          :disabled="!canRun || uploading"
          title="Upload a script compiled with pqmk superlumi-compile"
          @click="uploadCompiledFile"
        >
          Upload .slb…
        </button>
        <button
          type="button"
          class="btn btn-tonal"
          :disabled="!compiler || !active"
          :title="compiler ? 'Compile the script' : 'This build has no SuperLumi compiler'"
          @click="compile"
        >
          Compile
        </button>
        <button
          type="button"
          class="btn btn-filled"
          :disabled="!compiler || !active || !canRun || uploading"
          :title="
            compiler ? '' : 'This build has no SuperLumi compiler; upload a compiled .slb instead'
          "
          @click="compileAndUpload"
        >
          <AppIcon name="upload" :size="18" :stroke="2.2" />Upload &amp; run
        </button>
      </template>
    </PageHeader>

    <div v-if="superlumi.uploadState === 'waiting'" class="banner" role="alert">
      <AppIcon name="keymap" />
      <span>
        {{
          superlumi.confirmKeys === 2
            ? 'Press the two blinking keys on the keyboard together to run the script.'
            : 'Press the blinking key on the keyboard to run the script.'
        }}
        Any other key cancels.
      </span>
      <button type="button" class="btn btn-text" @click="superlumi.stopWaiting()">
        Stop waiting
      </button>
    </div>

    <div class="row">
      <aside
        class="card files"
        :class="{ sized: filesWidth !== null }"
        :style="filesWidth !== null ? { '--files-width': `${filesWidth}px` } : undefined"
        aria-label="Files"
      >
        <ResizeHandle
          v-model="filesWidth"
          class="files-resizer"
          :min="180"
          :max="480"
          label="File list width"
        />
        <div class="file-list">
          <div class="overline heading">Scripts</div>
          <div
            v-for="f in scripts.files"
            :key="f.id"
            class="file"
            :class="{ on: f.id === scripts.activeId }"
          >
            <input
              v-if="renaming === f.id"
              v-model="renameText"
              class="rename mono"
              aria-label="File name"
              @keydown.enter="finishRename"
              @keydown.escape="renaming = null"
              @blur="finishRename"
            />
            <button
              v-else
              type="button"
              class="file-name"
              :aria-pressed="f.id === scripts.activeId"
              title="Double-click to rename"
              @click="scripts.open(f.id)"
              @dblclick="startRename(f.id, f.name)"
            >
              {{ f.name }}
            </button>
            <button
              type="button"
              class="icon-btn small"
              aria-label="Rename"
              @click="startRename(f.id, f.name)"
            >
              <AppIcon name="edit" :size="16" />
            </button>
            <button
              type="button"
              class="icon-btn small"
              aria-label="Delete"
              @click="confirmDelete = f.id"
            >
              <AppIcon name="trash" :size="16" />
            </button>
          </div>
          <button
            type="button"
            class="overline heading toggle"
            :aria-expanded="showExamples"
            @click="showExamples = !showExamples"
          >
            Examples
            <AppIcon name="chevron" :size="16" :stroke="2.2" class="chevron" />
          </button>
          <template v-if="showExamples">
            <div
              v-for="e in EXAMPLES"
              :key="e.name"
              class="file"
              :class="{ on: scripts.activeId === `example:${e.name}` }"
            >
              <button
                type="button"
                class="file-name"
                :aria-pressed="scripts.activeId === `example:${e.name}`"
                :title="e.summary"
                @click="scripts.openExample(e.name)"
              >
                {{ e.name }}
              </button>
            </div>
          </template>
        </div>
        <div class="file-actions">
          <button type="button" class="btn btn-outlined" @click="scripts.create()">
            + New script
          </button>
          <button type="button" class="btn btn-text" @click="importScript">Open file…</button>
        </div>
      </aside>

      <section class="card editor" aria-label="Editor">
        <div class="tabs">
          <div
            v-for="f in scripts.openFiles"
            :key="f.id"
            class="tab"
            :class="{ on: f.id === scripts.activeId }"
          >
            <button
              type="button"
              class="mono"
              :title="f.example ? 'Example: editing it makes your own copy' : undefined"
              @click="scripts.open(f.id)"
            >
              {{ f.name }}<span v-if="f.example" class="example-tag">example</span>
            </button>
            <button
              type="button"
              class="close"
              :aria-label="`Close ${f.name}`"
              @click="scripts.close(f.id)"
            >
              <AppIcon name="close" :size="14" />
            </button>
          </div>
          <button
            v-if="active"
            type="button"
            class="icon-btn download"
            aria-label="Download script"
            title="Download"
            @click="download"
          >
            <AppIcon name="download" :size="20" />
          </button>
        </div>
        <div class="code">
          <SuperLumiEditor
            v-if="active"
            :file-id="active.id"
            :source="active.source"
            :diagnostics="problems"
            :copied-from="scripts.copiedFrom[active.id]"
            @change="(s) => active && scripts.update(active.id, s)"
            @cursor="(c) => (scripts.cursor = c)"
          />
          <p v-else class="muted empty">Open a script, or make a new one.</p>
        </div>
        <div class="statusbar">
          <span>{{ language }} · {{ scriptType }}</span>
          <span v-if="active?.example">Example: editing makes your own copy</span>
          <span>Ln {{ scripts.cursor.line }}, Col {{ scripts.cursor.column }}</span>
          <span>{{ status }}</span>
          <span class="push">{{ warnings }} warnings</span>
          <span>{{ errors }} errors</span>
        </div>
      </section>

      <aside class="card card-alt device" aria-label="Keyboard">
        <h2 class="side-title">Keyboard</h2>
        <template v-if="canRun && info">
          <div class="row-between">
            <span>Script</span><span class="muted">{{ info.loaded ? 'Loaded' : 'None' }}</span>
          </div>
          <div class="row-between">
            <span>Effect</span
            ><span class="muted">{{ info.active ? 'Running' : 'Not selected' }}</span>
          </div>
          <div class="row-between">
            <span>Last runtime error</span><span class="muted mono">{{ info.runtimeError }}</span>
          </div>
          <div class="row-between">
            <span>Uploads</span><span class="muted">{{ confirmText }}</span>
          </div>
          <div class="limits">
            <h2 class="side-title">Limits</h2>
            <div class="row-between">
              <span>Script size</span><span class="muted">{{ info.maxImage }} bytes</span>
            </div>
            <div class="row-between">
              <span>Arrays</span><span class="muted">{{ info.arena }} bytes</span>
            </div>
            <div class="row-between">
              <span>LEDs</span><span class="muted">{{ info.leds }}</span>
            </div>
            <div class="row-between">
              <span>Matrix</span><span class="muted">{{ info.rows }} × {{ info.cols }}</span>
            </div>
          </div>
          <div class="keep">
            <div>
              <div>Keep after restart</div>
              <div class="body-small">
                {{
                  info.storage
                    ? connection.pqp
                      ? 'Confirm once to run and again to save'
                      : 'Save uploaded scripts on the keyboard'
                    : 'This keyboard can’t save scripts'
                }}
              </div>
            </div>
            <M3Switch v-model="keep" label="Keep after restart" :disabled="!info.storage" />
          </div>
          <button
            type="button"
            class="btn btn-danger"
            :disabled="uploading"
            v-if="!connection.pqp || connection.pqp.has('script_erase', 'confirmed')"
            @click="confirmErase = true"
          >
            Stop &amp; erase script
          </button>
        </template>
        <p v-else-if="connection.ready && superlumi.unusable" class="body-small">
          This keyboard has SuperLumi, but the app can’t use it: {{ superlumi.unusable }}.
        </p>
        <p v-else-if="connection.ready" class="body-small">
          This keyboard’s firmware doesn’t have SuperLumi.
        </p>
        <p v-else class="body-small">
          Connect a keyboard with SuperLumi, over USB or its 2.4 GHz dongle, to run scripts. You can
          edit them without one.
          <RouterLink to="/">Connect</RouterLink>
        </p>
      </aside>
    </div>

    <section class="card output" aria-label="Output">
      <div class="out-tabs">
        <button type="button" :aria-pressed="tab === 'problems'" @click="tab = 'problems'">
          Problems ({{ problems.length }})
        </button>
        <button type="button" :aria-pressed="tab === 'console'" @click="tab = 'console'">
          Console
        </button>
      </div>
      <div class="out mono">
        <template v-if="tab === 'console'">
          <div v-for="(entry, i) in superlumi.log" :key="i" class="line">
            <span class="time">{{ entry.time }}</span><span class="tag" :class="entry.tag">{{
              entry.tag
            }}</span
            ><span>{{ entry.message }}</span>
          </div>
          <div v-if="!superlumi.log.length" class="muted">Nothing yet.</div>
        </template>
        <template v-else>
          <div v-for="(d, i) in problems" :key="i" class="line">
            <span class="time">{{ d.line }}:{{ d.column }}</span
            ><span class="tag" :class="d.severity">{{ d.severity }}</span
            ><span>{{ d.message }}</span>
          </div>
          <div v-if="!problems.length" class="muted">
            {{ compiler ? 'No problems.' : 'This build has no SuperLumi compiler.' }}
          </div>
        </template>
      </div>
    </section>

    <ConfirmDialog
      :model-value="confirmDelete !== null"
      title="Delete script?"
      confirm-label="Delete"
      danger
      @update:model-value="(v) => !v && (confirmDelete = null)"
      @confirm="confirmDelete && scripts.remove(confirmDelete)"
    >
      {{ deleteName }} is deleted from this browser. Download it first to keep a copy.
    </ConfirmDialog>
    <ConfirmDialog
      v-model="confirmErase"
      title="Stop the script?"
      confirm-label="Stop & erase"
      danger
      @confirm="erase"
    >
      The keyboard stops the running script and deletes the saved one; the lighting goes back to its
      saved effect.
    </ConfirmDialog>
  </main>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.meter {
  width: 80px;
  height: 4px;
  border-radius: 2px;
  background: var(--outline-variant);
  overflow: hidden;
}

.meter span {
  display: block;
  height: 100%;
  background: var(--primary);
}

.banner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 8px 8px 20px;
  border-radius: 16px;
  background: var(--tertiary-container);
  color: var(--on-tertiary-container);
  font-size: 14px;
}

.banner span {
  flex: 1;
}

.banner .btn-text {
  color: var(--on-tertiary-container);
}

.row {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: stretch;
}

.files-resizer {
  display: none;
}

.files {
  position: relative;
  flex: 1 1 220px;
  max-width: 280px;
  min-width: 200px;
  border-radius: 24px;
  padding: 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.heading {
  padding: 4px 12px 8px;
}

.toggle {
  border: 0;
  background: transparent;
  padding-top: 16px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.chevron {
  transition: transform 0.15s;
}

.toggle[aria-expanded='true'] .chevron {
  transform: rotate(90deg);
}

.file {
  display: flex;
  align-items: center;
  border-radius: 24px;
  padding-right: 4px;
  flex: none;
}

.file.on {
  background: var(--secondary-container);
}

.file-name {
  flex: 1;
  min-width: 0;
  height: 44px;
  border: 0;
  background: transparent;
  color: var(--on-surface);
  text-align: left;
  padding: 0 4px 0 16px;
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file.on .file-name {
  color: var(--on-secondary-container);
}

.icon-btn.small {
  width: 32px;
  height: 32px;
  opacity: 0;
}

.file:hover .icon-btn.small,
.file.on .icon-btn.small,
.icon-btn.small:focus-visible {
  opacity: 1;
}

.rename {
  flex: 1;
  height: 40px;
  margin: 2px 8px;
  border-radius: 20px;
  border: 2px solid var(--primary);
  background: var(--surface);
  padding: 0 14px;
  font-size: 13px;
  outline: none;
  min-width: 0;
}

.example-tag {
  margin-left: 8px;
  font-family: var(--font);
  font-size: 11px;
  color: var(--on-surface-variant);
}

/* Scripts and examples in one list, which scrolls; the actions stay under it */
.file-list {
  flex: 1 1 auto;
  min-height: 0;
  max-height: 480px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.file-actions {
  margin-top: auto;
  padding-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.editor {
  flex: 999 1 520px;
  min-width: 0;
  padding: 0;
  border-radius: 24px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.tabs {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  padding: 8px 12px 0;
  border-bottom: 1px solid var(--outline-variant);
  overflow-x: auto;
}

.tab {
  display: flex;
  align-items: center;
  border-bottom: 3px solid transparent;
}

.tab.on {
  border-bottom-color: var(--primary);
}

.tab button {
  border: 0;
  background: transparent;
  color: var(--on-surface-variant);
  font-size: 13px;
  padding: 10px 4px 10px 16px;
  white-space: nowrap;
}

.tab.on button {
  color: var(--on-surface);
}

.tab .close {
  padding: 10px 8px;
  display: flex;
}

.download {
  margin-left: auto;
  align-self: center;
}

.code {
  /* A fixed height, so the editor scrolls instead of growing with the script */
  flex: none;
  height: 560px;
  min-height: 300px;
  overflow: hidden;
}

/*
 * Side by side, the page fills the window and the editor takes the height left above the output; the page
 * only scrolls when the side panels need more room or the editor would get smaller than 320px.
 * (44px is the content's top and bottom padding.)
 */
@media (min-width: 1200px) {
  .page {
    min-height: calc(100dvh - 44px);
  }

  .row {
    flex: 1 1 0;
  }

  /* As tall as the editor: the list scrolls rather than making the page taller */
  .files {
    contain: size;
  }

  .files-resizer {
    display: block;
  }

  .files.sized {
    flex: 0 0 var(--files-width);
    max-width: none;
    min-width: 0;
  }

  .file-list {
    max-height: none;
  }

  .code {
    flex: 1 1 0;
    height: auto;
    min-height: 320px;
  }
}

.empty {
  padding: 24px;
}

.statusbar {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  padding: 6px 16px;
  background: var(--surface-container);
  font-size: 12px;
  color: var(--on-surface-variant);
}

.push {
  margin-left: auto;
}

.device {
  flex: 1 1 260px;
  max-width: 340px;
  min-width: 240px;
  border-radius: 24px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.side-title {
  margin: 0;
  font-size: 18px;
  font-weight: 500;
}

.limits {
  border-top: 1px solid var(--outline-variant);
  padding-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.keep {
  border-top: 1px solid var(--outline-variant);
  padding-top: 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 16px;
}

.keep > div {
  flex: 1;
}

.device p {
  margin: 0;
}

.output {
  padding: 0;
  border-radius: 24px;
  overflow: hidden;
}

.out-tabs {
  display: flex;
  gap: 4px;
  padding: 0 12px;
  border-bottom: 1px solid var(--outline-variant);
}

.out-tabs button {
  height: 44px;
  padding: 0 16px;
  border: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: var(--on-surface-variant);
  font-size: 14px;
  font-weight: 500;
}

.out-tabs button[aria-pressed='true'] {
  border-bottom-color: var(--primary);
  color: var(--on-surface);
}

.out {
  padding: 12px 16px;
  font-size: 12px;
  line-height: 22px;
  min-height: 132px;
  max-height: 260px;
  overflow: auto;
}

.line {
  display: flex;
  gap: 16px;
  white-space: pre-wrap;
}

.time {
  color: var(--outline);
  flex: none;
}

.tag {
  width: 64px;
  flex: none;
  color: var(--primary);
}

.tag.run {
  color: var(--tertiary);
}

.tag.keyboard {
  color: var(--on-secondary-container);
}

.tag.error {
  color: var(--error);
}

.tag.warning {
  color: var(--warning);
}
</style>
