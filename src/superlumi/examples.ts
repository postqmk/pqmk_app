/**
 * The firmware's SuperLumi scripts (quantum/superlumi): every core RGB matrix effect as a script, and the chomper.
 */
const files = import.meta.glob<string>('./examples/*.slumi', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export interface ExampleScript {
  name: string
  source: string
  /** The first comment line, which says what it does. */
  summary: string
}

export const EXAMPLES: ExampleScript[] = Object.entries(files)
  .map(([path, source]) => ({
    name: path.replace(/^.*\//, ''),
    source,
    summary: (/^\/\/\s*(.*)$/m.exec(source)?.[1] ?? '').replace(/:.*$/, ''),
  }))
  .sort((a, b) =>
    a.name === 'chomper.slumi' ? -1 : b.name === 'chomper.slumi' ? 1 : a.name.localeCompare(b.name),
  )
