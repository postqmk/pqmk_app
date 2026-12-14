/**
 * VIA v3 menus: the keyboard's settings (lighting, mostly) as custom values on channels. Definitions either list
 * their own menus or name built-in ones; the built-in ones are QMK's standard lighting and audio channels.
 */

export type MenuItemType = 'range' | 'dropdown' | 'color' | 'toggle' | 'keycode'

export interface MenuItem {
  label: string
  type: MenuItemType | string
  /** [value name, channel, value id] */
  content: [string, number, number, ...number[]]
  options?: unknown
  showIf?: string
}

export interface MenuGroup {
  label: string
  showIf?: string
  content: (MenuItem | MenuGroup)[]
}

export interface MenuSection {
  label: string
  content: MenuGroup[]
}

export const enum Channel {
  Custom = 0,
  Backlight = 1,
  Rgblight = 2,
  RgbMatrix = 3,
  Audio = 4,
  LedMatrix = 5,
}

const RGB_MATRIX_EFFECTS = [
  'All Off',
  'Solid Color',
  'Alphas Mods',
  'Gradient Up/Down',
  'Gradient Left/Right',
  'Breathing',
  'Band Sat',
  'Band Val',
  'Band Pinwheel Sat',
  'Band Pinwheel Val',
  'Band Spiral Sat',
  'Band Spiral Val',
  'Cycle All',
  'Cycle Left/Right',
  'Cycle Up/Down',
  'Rainbow Moving Chevron',
  'Cycle Out/In',
  'Cycle Out/In Dual',
  'Cycle Pinwheel',
  'Cycle Spiral',
  'Dual Beacon',
  'Rainbow Beacon',
  'Rainbow Pinwheels',
  'Raindrops',
  'Jellybean Raindrops',
  'Hue Breathing',
  'Hue Pendulum',
  'Hue Wave',
  'Pixel Rain',
  'Pixel Flow',
  'Pixel Fractal',
  'Typing Heatmap',
  'Digital Rain',
  'Solid Reactive Simple',
  'Solid Reactive',
  'Solid Reactive Wide',
  'Solid Reactive Multi Wide',
  'Solid Reactive Cross',
  'Solid Reactive Multi Cross',
  'Solid Reactive Nexus',
  'Solid Reactive Multi Nexus',
  'Splash',
  'Multi Splash',
  'Solid Splash',
  'Solid Multi Splash',
]

const RGBLIGHT_EFFECTS = [
  'All Off',
  'Solid Color',
  'Breathing 1',
  'Breathing 2',
  'Breathing 3',
  'Breathing 4',
  'Rainbow Mood 1',
  'Rainbow Mood 2',
  'Rainbow Mood 3',
  'Rainbow Swirl 1',
  'Rainbow Swirl 2',
  'Rainbow Swirl 3',
  'Rainbow Swirl 4',
  'Rainbow Swirl 5',
  'Rainbow Swirl 6',
  'Snake 1',
  'Snake 2',
  'Snake 3',
  'Snake 4',
  'Snake 5',
  'Snake 6',
  'Knight 1',
  'Knight 2',
  'Knight 3',
  'Christmas',
  'Gradient 1',
  'Gradient 2',
  'Gradient 3',
  'Gradient 4',
  'Gradient 5',
  'Gradient 6',
  'Gradient 7',
  'Gradient 8',
  'Gradient 9',
  'Gradient 10',
  'RGB Test',
  'Alternating',
  'Twinkle 1',
  'Twinkle 2',
  'Twinkle 3',
  'Twinkle 4',
  'Twinkle 5',
  'Twinkle 6',
]

function lightingGroup(
  label: string,
  prefix: string,
  channel: Channel,
  effects: string[] | null,
  color: boolean,
): MenuGroup {
  const items: MenuItem[] = [
    {
      label: 'Brightness',
      type: 'range',
      options: [0, 255],
      content: [`id_${prefix}_brightness`, channel, 1],
    },
  ]
  if (effects) {
    items.push({
      label: 'Effect',
      type: 'dropdown',
      options: effects,
      content: [`id_${prefix}_effect`, channel, 2],
    })
    items.push({
      label: 'Effect speed',
      type: 'range',
      options: [0, 255],
      showIf: `{id_${prefix}_effect} != 0`,
      content: [`id_${prefix}_effect_speed`, channel, 3],
    })
  }
  if (color)
    items.push({
      label: 'Color',
      type: 'color',
      showIf: `{id_${prefix}_effect} != 0`,
      content: [`id_${prefix}_color`, channel, 4],
    })
  return { label, content: items }
}

const BUILT_IN: Record<string, () => MenuSection> = {
  qmk_rgb_matrix: () => ({
    label: 'Lighting',
    content: [
      lightingGroup('Backlight', 'qmk_rgb_matrix', Channel.RgbMatrix, RGB_MATRIX_EFFECTS, true),
    ],
  }),
  qmk_rgblight: () => ({
    label: 'Lighting',
    content: [lightingGroup('Underglow', 'qmk_rgblight', Channel.Rgblight, RGBLIGHT_EFFECTS, true)],
  }),
  qmk_backlight: () => ({
    label: 'Lighting',
    content: [
      {
        label: 'Backlight',
        content: [
          {
            label: 'Brightness',
            type: 'range',
            options: [0, 255],
            content: ['id_qmk_backlight_brightness', 1, 1],
          },
          { label: 'Breathing', type: 'toggle', content: ['id_qmk_backlight_effect', 1, 2] },
        ],
      },
    ],
  }),
  qmk_backlight_rgblight: () => ({
    label: 'Lighting',
    content: [...BUILT_IN.qmk_backlight!().content, ...BUILT_IN.qmk_rgblight!().content],
  }),
  qmk_led_matrix: () => ({
    label: 'Lighting',
    content: [
      {
        label: 'Backlight',
        content: [
          {
            label: 'Brightness',
            type: 'range',
            options: [0, 255],
            content: ['id_qmk_led_matrix_brightness', 5, 1],
          },
          {
            label: 'Effect',
            type: 'range',
            options: [0, 255],
            content: ['id_qmk_led_matrix_effect', 5, 2],
          },
          {
            label: 'Effect speed',
            type: 'range',
            options: [0, 255],
            content: ['id_qmk_led_matrix_effect_speed', 5, 3],
          },
        ],
      },
    ],
  }),
  qmk_audio: () => ({
    label: 'Audio',
    content: [
      {
        label: 'Audio',
        content: [
          { label: 'Enable audio', type: 'toggle', content: ['id_qmk_audio_enable', 4, 1] },
          {
            label: 'Enable audio clicky',
            type: 'toggle',
            content: ['id_qmk_audio_clicky_enable', 4, 2],
          },
        ],
      },
    ],
  }),
}

/** The definition's menus with built-in names replaced by their sections; unknown names are dropped. */
export function resolveMenus(menus: (string | MenuSection)[] | undefined): MenuSection[] {
  return (menus ?? []).flatMap((m) => {
    if (typeof m !== 'string') return [m]
    const builtIn = BUILT_IN[m]
    return builtIn ? [builtIn()] : []
  })
}

export function isGroup(entry: MenuItem | MenuGroup): entry is MenuGroup {
  return !('type' in entry)
}

/** Every item of the menus, for reading their values. */
export function menuItems(sections: MenuSection[]): MenuItem[] {
  const out: MenuItem[] = []
  const walk = (entries: (MenuItem | MenuGroup)[]) => {
    for (const e of entries) {
      if (isGroup(e)) walk(e.content)
      else out.push(e)
    }
  }
  for (const s of sections) walk(s.content)
  return out
}

export const SUPPORTED_TYPES: readonly string[] = [
  'range',
  'dropdown',
  'color',
  'toggle',
  'keycode',
]

export function rangeOf(item: MenuItem): [number, number] {
  const o = item.options
  if (Array.isArray(o) && typeof o[0] === 'number' && typeof o[1] === 'number') return [o[0], o[1]]
  return [0, 255]
}

/** How many bytes a value takes on the wire. */
export function valueSize(item: MenuItem): number {
  switch (item.type) {
    case 'color':
    case 'keycode':
      return 2
    case 'range':
      return rangeOf(item)[1] > 255 ? 2 : 1
    default:
      return 1
  }
}

export function dropdownOptions(item: MenuItem): { label: string; value: number }[] {
  const o = Array.isArray(item.options) ? item.options : []
  return o.map((entry: unknown, i: number) =>
    Array.isArray(entry)
      ? { label: String(entry[0]), value: Number(entry[1]) }
      : { label: String(entry), value: i },
  )
}

export function toggleValues(item: MenuItem): [number, number] {
  const o = item.options
  if (Array.isArray(o) && typeof o[0] === 'number' && typeof o[1] === 'number') return [o[0], o[1]]
  return [0, 1]
}

/** A value as numbers: [n] for most items, [hue, saturation] for colours. */
export type MenuValue = number[]

export function decodeValue(item: MenuItem, bytes: number[]): MenuValue {
  if (item.type === 'color') return [bytes[0] ?? 0, bytes[1] ?? 0]
  if (valueSize(item) === 2) return [((bytes[0] ?? 0) << 8) | (bytes[1] ?? 0)]
  return [bytes[0] ?? 0]
}

export function encodeValue(item: MenuItem, value: MenuValue): number[] {
  if (item.type === 'color') return [(value[0] ?? 0) & 0xff, (value[1] ?? 0) & 0xff]
  const v = value[0] ?? 0
  return valueSize(item) === 2 ? [(v >> 8) & 0xff, v & 0xff] : [v & 0xff]
}
