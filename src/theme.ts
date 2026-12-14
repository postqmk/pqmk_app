/**
 * The colour themes from the design (Settings · theme). The choice is kept in this browser and applies at once:
 * main.css has each theme's colours under [data-theme] on <html>.
 */
import { ref } from 'vue'

export const THEMES = [
  {
    id: 'violet',
    name: 'Electric violet',
    note: 'Default',
    mood: 'Cool and futuristic. Leans into the quantum theme without going neon.',
  },
  {
    id: 'amber',
    name: 'Phosphor amber',
    note: 'Warm',
    mood: 'Warm and retro, like an old amber terminal. The most energetic of the four.',
  },
  {
    id: 'lime',
    name: 'Acid lime',
    note: 'High contrast',
    mood: 'Hacker-green with a modern edge. Very legible.',
  },
  {
    id: 'magenta',
    name: 'Quantum magenta',
    note: 'Bold',
    mood: 'Bold and playful. Stands out most in screenshots.',
  },
] as const

export type ThemeId = (typeof THEMES)[number]['id']

const STORAGE_KEY = 'pqmk.theme'
const DEFAULT: ThemeId = 'violet'

function stored(): ThemeId {
  const id = localStorage.getItem(STORAGE_KEY)
  return THEMES.some((t) => t.id === id) ? (id as ThemeId) : DEFAULT
}

/** The theme in use. */
export const theme = ref<ThemeId>(stored())

export function setTheme(id: ThemeId) {
  theme.value = id
  localStorage.setItem(STORAGE_KEY, id)
  applyTheme()
}

/** Colours the page, and the tab's icon, with the theme. main.ts calls it before the app first renders. */
export function applyTheme() {
  document.documentElement.dataset.theme = theme.value
  void colourFavicon()
}

let faviconUrl: string | null = null

/** The favicon is the logo mark: the theme's primary container on light tab bars, its primary on dark ones. */
async function colourFavicon() {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) return
  const style = getComputedStyle(document.documentElement)
  const light = style.getPropertyValue('--primary-container').trim()
  const dark = style.getPropertyValue('--primary').trim()
  if (!light || !dark) return
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}favicon.svg`)
    if (!response.ok) return
    const svg = (await response.text()).replace(
      /circle\{fill:[^}]*\}@media \(prefers-color-scheme:dark\)\{circle\{fill:[^}]*\}\}/,
      `circle{fill:${light}}@media (prefers-color-scheme:dark){circle{fill:${dark}}}`,
    )
    if (faviconUrl) URL.revokeObjectURL(faviconUrl)
    faviconUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    link.href = faviconUrl
  } catch {
    // The plain favicon stays
  }
}
