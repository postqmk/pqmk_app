/**
 * The seam for the SuperLumi compiler. main.ts registers the firmware's compiler built to WebAssembly
 * (wasmCompiler.ts) when the build has it; without one, the Scripts page edits scripts and uploads compiled ones
 * (.slb files from `pqmk superlumi-compile`).
 */

export interface Diagnostic {
  /** 1-based */
  line: number
  /** 1-based */
  column: number
  endLine?: number
  endColumn?: number
  severity: 'error' | 'warning'
  message: string
}

export interface CompileResult {
  /** The bytecode image, if compiling succeeded. */
  image?: Uint8Array
  diagnostics: Diagnostic[]
}

export interface CompileOptions {
  filename: string
  /** The x coordinate range the script expects (100 by default). */
  range: number
}

export interface SuperLumiCompiler {
  compile(source: string, options: CompileOptions): Promise<CompileResult>
}

let current: SuperLumiCompiler | null = null

export function registerCompiler(compiler: SuperLumiCompiler | null): void {
  current = compiler
}

export function getCompiler(): SuperLumiCompiler | null {
  return current
}
