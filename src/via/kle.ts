/**
 * A parser for the keyboard-layout-editor.com raw data VIA definitions use, following kle-serial: positions,
 * sizes, rotation and the legends, reordered to KLE's canonical 12 positions.
 */

export interface KleKey {
  x: number
  y: number
  w: number
  h: number
  /** Rotation in degrees around (rx, ry), in key units. */
  r: number
  rx: number
  ry: number
  /** Legends in canonical order: 0 top left ... 4 centre ... 8 bottom right ... */
  labels: string[]
  /** A decal: a label on the layout, not a key. */
  decal: boolean
}

type KleProps = Record<string, unknown>

/** kle-serial's map from legend order in the data to canonical positions, per alignment. */
const LABEL_MAP: number[][] = [
  [0, 6, 2, 8, 9, 11, 3, 5, 1, 4, 7, 10],
  [1, 7, -1, -1, 9, 11, 4, -1, -1, -1, -1, 10],
  [3, -1, 5, -1, 9, 11, -1, -1, 4, -1, -1, 10],
  [4, -1, -1, -1, 9, 11, -1, -1, -1, -1, -1, 10],
  [0, 6, 2, 8, 10, -1, 3, 5, 1, 4, 7, -1],
  [1, 7, -1, -1, 10, -1, 4, -1, -1, -1, -1, -1],
  [3, -1, 5, -1, 10, -1, -1, -1, 4, -1, -1, -1],
  [4, -1, -1, -1, 10, -1, -1, -1, -1, -1, -1, -1],
]

function reorderLabels(text: string, align: number): string[] {
  const map = LABEL_MAP[align] ?? LABEL_MAP[4]!
  const labels: string[] = []
  text.split('\n').forEach((label, i) => {
    const at = map[i]
    if (label && at !== undefined && at >= 0) labels[at] = label
  })
  return labels
}

const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined

export class KleError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'KleError'
  }
}

export function parseKle(rows: unknown): KleKey[] {
  if (!Array.isArray(rows)) throw new KleError('The layout must be a list of rows')
  const keys: KleKey[] = []
  const current = { x: 0, y: 0, w: 1, h: 1, r: 0, rx: 0, ry: 0, align: 4, decal: false }
  const cluster = { x: 0, y: 0 }
  let first = true
  for (const row of rows) {
    if (!Array.isArray(row)) {
      // The optional keyboard metadata object comes first; it has nothing VIA uses
      if (first && row && typeof row === 'object') {
        first = false
        continue
      }
      throw new KleError('Every row of the layout must be a list')
    }
    first = false
    row.forEach((item: unknown, k: number) => {
      if (typeof item === 'string') {
        keys.push({
          x: current.x,
          y: current.y,
          w: current.w,
          h: current.h,
          r: current.r,
          rx: current.rx,
          ry: current.ry,
          labels: reorderLabels(item, current.align),
          decal: current.decal,
        })
        current.x += current.w
        current.w = 1
        current.h = 1
        current.decal = false
        return
      }
      if (!item || typeof item !== 'object') throw new KleError('Unexpected item in the layout')
      const props = item as KleProps
      const r = num(props.r)
      if (r !== undefined) {
        if (k !== 0) throw new KleError('Rotation can only change at the start of a row')
        current.r = r
      }
      const rx = num(props.rx)
      if (rx !== undefined) {
        if (k !== 0) throw new KleError('Rotation can only change at the start of a row')
        current.rx = cluster.x = rx
        current.x = cluster.x
        current.y = cluster.y
      }
      const ry = num(props.ry)
      if (ry !== undefined) {
        if (k !== 0) throw new KleError('Rotation can only change at the start of a row')
        current.ry = cluster.y = ry
        current.x = cluster.x
        current.y = cluster.y
      }
      const a = num(props.a)
      if (a !== undefined) current.align = a
      current.x += num(props.x) ?? 0
      current.y += num(props.y) ?? 0
      current.w = num(props.w) ?? current.w
      current.h = num(props.h) ?? current.h
      if (props.d === true) current.decal = true
    })
    current.y += 1
    current.x = current.rx
  }
  return keys
}

/** The corners of a key after rotation, in key units. */
export function keyCorners(
  key: Pick<KleKey, 'x' | 'y' | 'w' | 'h' | 'r' | 'rx' | 'ry'>,
): [number, number][] {
  const corners: [number, number][] = [
    [key.x, key.y],
    [key.x + key.w, key.y],
    [key.x + key.w, key.y + key.h],
    [key.x, key.y + key.h],
  ]
  if (!key.r) return corners
  const a = (key.r * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  return corners.map(([x, y]) => {
    const dx = x - key.rx
    const dy = y - key.ry
    return [key.rx + dx * cos - dy * sin, key.ry + dx * sin + dy * cos]
  })
}
