import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { beforeAll, describe, expect, it } from 'vitest'

import { checkImage } from '@/superlumi/protocol'
import { runSlumic } from '@/superlumi/slumic'

// Built by scripts/build_compiler.sh; without it there's nothing to test. (Paths are from the app's root: under
// jsdom, import.meta.url isn't a file URL.)
const path = resolve('src/superlumi/wasm/slumic.wasm')
const chomper = readFileSync(resolve('src/superlumi/examples/chomper.slumi'), 'utf8')

describe.skipIf(!existsSync(path))('the SuperLumi compiler (slumic.wasm)', () => {
  let module: WebAssembly.Module
  beforeAll(async () => {
    module = await WebAssembly.compile(readFileSync(path))
  })

  it('compiles a script to a valid image', async () => {
    const result = await runSlumic(module, chomper, { filename: 'chomper.slumi', range: 100 })
    expect(result.diagnostics).toEqual([])
    expect(checkImage(result.image!)).toBeNull()
  })

  it('uses the firmware VM slots for all four host inputs', async () => {
    const source = 'render { color rgb(host0, host1, host2 + host3) }'
    const result = await runSlumic(module, source, { filename: 'hosts.slumi', range: 100 })
    expect(result.diagnostics).toEqual([])
    // Native compile_source(source, 'hosts.slumi', 100).to_bytes().hex() at 44b9123d5a.
    expect(Buffer.from(result.image!).toString('hex')).toBe(
      '534c030001002c00ffff0000ffff0d0e000001000d0f000001000d10000001000d1100000100100b183948b5',
    )
  })

  it('reports an error where it is', async () => {
    const result = await runSlumic(module, 'render {\n  let x = 1 +\n}\n', {
      filename: 'broken.slumi',
      range: 100,
    })
    expect(result.image).toBeUndefined()
    expect(result.diagnostics).toEqual([
      { line: 2, column: 14, severity: 'error', message: 'expected an expression' },
    ])
  })

  it('compiles the same script again in a fresh instance', async () => {
    const a = await runSlumic(module, chomper, { filename: 'chomper.slumi', range: 100 })
    const b = await runSlumic(module, chomper, { filename: 'chomper.slumi', range: 100 })
    expect(b.image).toEqual(a.image)
  })
})
