import { defineStore } from 'pinia'
import { ref } from 'vue'

import {
  checkImage,
  ConfirmMode,
  NotSuperLumiError,
  type SuperLumiInfo,
} from '@/superlumi/protocol'
import { useConnectionStore } from './connection'

export type LogTag = 'compile' | 'upload' | 'run' | 'keyboard' | 'error'

export interface LogEntry {
  time: string
  tag: LogTag
  message: string
}

export type UploadState = 'idle' | 'sending' | 'waiting' | 'saving'

/** The keyboard's SuperLumi support, and the console of the Scripts page. */
export const useSuperLumiStore = defineStore('superlumi', () => {
  /** null: not asked yet (or no keyboard) */
  const supported = ref<boolean | null>(null)
  /** Why the keyboard's SuperLumi can't be used although it answers, such as another protocol version. */
  const unusable = ref<string | null>(null)
  const info = ref<SuperLumiInfo | null>(null)
  const log = ref<LogEntry[]>([])
  const uploadState = ref<UploadState>('idle')
  /** How many keys to press to confirm the waiting upload. */
  const confirmKeys = ref<1 | 2>(1)
  let abort: AbortController | null = null

  const connection = useConnectionStore()

  function write(tag: LogTag, message: string) {
    const time = new Date().toLocaleTimeString(undefined, { hour12: false })
    log.value = [...log.value.slice(-199), { time, tag, message }]
  }

  function resetDevice() {
    supported.value = null
    unusable.value = null
    info.value = null
    abort?.abort()
    uploadState.value = 'idle'
  }

  function client() {
    const c = connection.superlumi
    if (!c) throw new Error('No keyboard connected')
    return c
  }

  async function probe() {
    const c = connection.superlumi
    if (!c) {
      supported.value = false
      return
    }
    try {
      info.value = await c.info()
      supported.value = true
      unusable.value = null
    } catch (e) {
      supported.value = false
      info.value = null
      if (e instanceof NotSuperLumiError) {
        unusable.value = null
      } else {
        unusable.value = e instanceof Error ? e.message : String(e)
        write('error', unusable.value)
      }
    }
  }

  async function refresh() {
    info.value = await client().info()
  }

  /** Why an image can't go to this keyboard, or null. */
  function problemWith(image: Uint8Array, save: boolean): string | null {
    const i = info.value
    if (!i) return 'No keyboard with SuperLumi connected'
    if (i.confirm === ConfirmMode.Locked)
      return 'This keyboard takes no uploads: its firmware has no confirm key with an LED'
    const bad = checkImage(image)
    if (bad) return bad
    if (image[2] !== i.bytecode)
      return `The keyboard runs bytecode version ${i.bytecode}, the script is ${image[2]}`
    if (image.length > i.maxImage)
      return `The script is ${image.length} bytes; the keyboard takes up to ${i.maxImage}`
    if (save && !i.storage) return 'This keyboard can’t keep scripts after a restart'
    return null
  }

  async function upload(image: Uint8Array, name: string, save: boolean) {
    const c = client()
    const problem = problemWith(image, save)
    if (problem) {
      write('error', problem)
      throw new Error(problem)
    }
    abort = new AbortController()
    uploadState.value = 'sending'
    write('upload', `${name} → ${image.length} bytes`)
    try {
      await c.upload(image, info.value!, {
        signal: abort.signal,
        waiting: ({ keys }) => {
          confirmKeys.value = keys
          uploadState.value = 'waiting'
          write(
            'keyboard',
            keys === 2
              ? 'Press the two blinking keys together to run the script; any other key cancels'
              : 'Press the blinking key to run the script; any other key cancels',
          )
        },
      })
      if (save) {
        uploadState.value = 'saving'
        await c.save(image)
      }
      write('run', save ? `${name} is running, and kept after restarts` : `${name} is running`)
      await refresh()
    } catch (e) {
      write('error', e instanceof Error ? e.message : String(e))
      throw e
    } finally {
      uploadState.value = 'idle'
      abort = null
    }
  }

  /** Stops waiting for the confirmation here; the keyboard gives up by itself after its timeout. */
  function stopWaiting() {
    abort?.abort()
  }

  async function erase() {
    try {
      const deleted = await client().erase()
      write(
        'run',
        deleted
          ? 'Stopped the running script and deleted the saved one'
          : 'Stopped the running script; this keyboard can’t save scripts, so there was none to delete',
      )
      await refresh()
    } catch (e) {
      write('error', e instanceof Error ? e.message : String(e))
      throw e
    }
  }

  return {
    supported,
    unusable,
    info,
    log,
    uploadState,
    confirmKeys,
    write,
    resetDevice,
    probe,
    refresh,
    problemWith,
    upload,
    stopWaiting,
    erase,
  }
})
