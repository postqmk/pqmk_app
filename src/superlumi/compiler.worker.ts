/**
 * Runs the SuperLumi compiler off the main thread: compiling the 10 MB module and starting Python take a moment.
 * The module is fetched and compiled on the first request and kept for the next.
 */
import type { CompileOptions, CompileResult } from './compiler'
import { runSlumic } from './slumic'

export interface WorkerRequest {
  id: number
  url: string
  source: string
  options: CompileOptions
}

export type WorkerResponse = { id: number; result: CompileResult } | { id: number; error: string }

let module: Promise<WebAssembly.Module> | null = null

async function load(url: string): Promise<WebAssembly.Module> {
  const response = await fetch(url)
  if (!response.ok)
    throw new Error(`Could not load the SuperLumi compiler (HTTP ${response.status})`)
  return WebAssembly.compile(await response.arrayBuffer())
}

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const { id, url, source, options } = event.data
  let response: WorkerResponse
  try {
    module ??= load(url)
    response = { id, result: await runSlumic(await module, source, options) }
  } catch (e) {
    // Let a failed load be tried again on the next request
    if (
      module &&
      (await module.then(
        () => false,
        () => true,
      ))
    )
      module = null
    response = { id, error: e instanceof Error ? e.message : String(e) }
  }
  const image = 'result' in response ? response.result.image : undefined
  postMessage(response, { transfer: image ? [image.buffer] : [] })
})
