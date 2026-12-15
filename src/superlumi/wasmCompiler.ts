/**
 * The SuperLumi compiler built from the firmware (scripts/build_compiler.sh), run in a worker. The build is optional:
 * without src/superlumi/wasm/slumic.wasm the app has no compiler, and the Scripts page only uploads compiled scripts.
 */
import type { SuperLumiCompiler } from './compiler'
import type { WorkerRequest, WorkerResponse } from './compiler.worker'

const found = import.meta.glob<string>('./wasm/slumic.wasm', {
  query: '?url',
  import: 'default',
  eager: true,
})

/** The URL of the compiler's module, if this build has one. */
export const compilerUrl: string | null = Object.values(found)[0] ?? null

export function createWasmCompiler(url: string): SuperLumiCompiler {
  let worker: Worker | null = null
  let next = 0
  const pending = new Map<
    number,
    { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void }
  >()

  function start(): Worker {
    const w = new Worker(new URL('./compiler.worker.ts', import.meta.url), { type: 'module' })
    w.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      pending.get(event.data.id)?.resolve(event.data)
      pending.delete(event.data.id)
    })
    w.addEventListener('error', (event) => {
      // The worker itself failed (not a compile): fail what's waiting and start a new one next time
      for (const { reject } of pending.values())
        reject(new Error(event.message || 'The compiler worker failed'))
      pending.clear()
      w.terminate()
      worker = null
    })
    return w
  }

  return {
    async compile(source, options) {
      worker ??= start()
      const id = next++
      const request: WorkerRequest = { id, url, source, options }
      const response = await new Promise<WorkerResponse>((resolve, reject) => {
        pending.set(id, { resolve, reject })
        worker!.postMessage(request)
      })
      if ('error' in response) throw new Error(response.error)
      return response.result
    },
  }
}
