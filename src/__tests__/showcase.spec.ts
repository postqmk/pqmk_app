import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it.each(['production', 'development'])('omits project links in %s mode', async (mode) => {
  vi.stubEnv('MODE', mode)
  const { ProjectLinks } = await import('@/showcase')
  const wrapper = mount({ render: () => h('div', [h(ProjectLinks)]) })
  await flushPromises()
  expect(wrapper.findAll('a')).toHaveLength(0)
})

it('links to both PQMK repositories in showcase mode', async () => {
  vi.stubEnv('MODE', 'showcase')
  const { ProjectLinks } = await import('@/showcase')
  const wrapper = mount({ render: () => h('div', [h(ProjectLinks)]) })
  await vi.waitFor(() => expect(wrapper.findAll('a')).toHaveLength(2))
  const links = wrapper.findAll('a')
  expect(links[0]?.attributes('href')).toBe('https://github.com/postqmk/pqmk_firmware')
  expect(links[1]?.attributes('href')).toBe('https://github.com/postqmk/pqmk_app')
  for (const link of links) {
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toContain('noopener')
  }
})
