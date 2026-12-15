import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import { useScriptsStore } from '@/stores/scripts'

describe('scripts', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('opens the chomper example the first time, without a copy', () => {
    const scripts = useScriptsStore()
    expect(scripts.files).toEqual([])
    expect(scripts.active).toMatchObject({ name: 'chomper.slumi', example: true })
  })

  it('makes a copy of an example on its first change', () => {
    const scripts = useScriptsStore()
    const example = scripts.active!
    scripts.update(example.id, example.source)
    expect(scripts.files).toEqual([])

    scripts.update(example.id, example.source + '\n// mine\n')
    expect(scripts.files).toHaveLength(1)
    const copy = scripts.files[0]!
    expect(copy).toMatchObject({ name: 'chomper.slumi', source: example.source + '\n// mine\n' })
    expect(scripts.activeId).toBe(copy.id)
    expect(scripts.openIds).toEqual([copy.id])
    expect(scripts.copiedFrom[copy.id]).toBe(example.id)

    // Opening the example again shows it unchanged; editing it makes another copy
    scripts.openExample('chomper.slumi')
    expect(scripts.active).toMatchObject({ source: example.source, example: true })
    scripts.update(example.id, 'type animation\n')
    expect(scripts.files.map((f) => f.name)).toEqual(['chomper.slumi', 'chomper-2.slumi'])
  })

  it('deletes scripts, and keeps them deleted', async () => {
    const scripts = useScriptsStore()
    const file = scripts.create('mine.slumi', 'type animation\n')
    await nextTick()
    expect(localStorage.getItem('pqmk.scripts')).toContain('mine.slumi')
    scripts.remove(file.id)
    expect(scripts.files).toEqual([])
    expect(scripts.openIds).not.toContain(file.id)
    await nextTick()

    setActivePinia(createPinia())
    const again = useScriptsStore()
    expect(again.files).toEqual([])
    // The tabs are as they were: only the example that was open
    expect(again.openIds).toEqual(['example:chomper.slumi'])
  })
})
