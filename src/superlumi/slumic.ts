/**
 * Runs slumic.wasm, the firmware's SuperLumi compiler built for WASI by scripts/build_compiler.sh. The program reads
 * one JSON request on stdin, writes one JSON result on stdout and exits, so each compile gets a fresh instance.
 */
import { ConsoleStdout, File, OpenFile, WASI } from '@bjorn3/browser_wasi_shim'

import type { CompileOptions, CompileResult } from './compiler'

interface Output {
  image?: string
  error?: { line: number; col: number; message: string }
}

export async function runSlumic(
  module: WebAssembly.Module,
  source: string,
  options: CompileOptions,
): Promise<CompileResult> {
  const request = JSON.stringify({ source, filename: options.filename, range: options.range })
  const stdout: Uint8Array[] = []
  const stderr: string[] = []
  const wasi = new WASI(
    ['slumic'],
    [],
    [
      new OpenFile(new File(new TextEncoder().encode(request))),
      new ConsoleStdout((chunk) => stdout.push(chunk)),
      ConsoleStdout.lineBuffered((line) => stderr.push(line)),
    ],
    { debug: false },
  )
  const instance = await WebAssembly.instantiate(module, {
    wasi_snapshot_preview1: wasi.wasiImport,
  })
  const code = wasi.start(instance as Parameters<WASI['start']>[0])
  if (code !== 0) {
    // A Python traceback ends with the exception
    const last = stderr.filter((line) => line.trim()).pop()
    throw new Error(
      `The SuperLumi compiler stopped with exit code ${code}${last ? `: ${last}` : ''}`,
    )
  }

  const output = JSON.parse(new TextDecoder().decode(concat(stdout))) as Output
  if (output.error) {
    const { line, col, message } = output.error
    return { diagnostics: [{ line, column: col, severity: 'error', message }] }
  }
  if (typeof output.image !== 'string') throw new Error('The SuperLumi compiler gave no bytecode')
  return { image: fromHex(output.image), diagnostics: [] }
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}
