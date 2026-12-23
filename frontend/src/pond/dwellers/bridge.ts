import { distanceTo, type Point } from '../geometry'
import { accentTone, bankTone, fixed, tone } from '../palette'
import type { PondLayout } from '../pond-layout'
import { type Paint, SHADOW } from './dweller'

export interface Bridge {
  /** Points along the middle, close together, each with its direction and distance from the start. */
  path: (Point & { heading: number; way: number })[]
  /** Half the width with the rails. */
  half: number
}

/** A curved footbridge, or none where a text or a cover is in the way. */
export const placeBridge = ({ width, calm, names }: PondLayout): Bridge | undefined => {
  const half = 11
  // From the bank to the right edge, steep at first and then flatter.
  const place = (share: number): Point => ({
    x: width * (0.585 + 0.45 * share),
    y: width * 0.165 * share ** 0.68 - 14,
  })

  const count = width * 3
  const path: Bridge['path'] = []
  let way = 0
  for (let step = 0; step < count; step++) {
    const point = place(step / count)
    const next = place((step + 1) / count)
    path.push({ ...point, way, heading: Math.atan2(next.y - point.y, next.x - point.x) })
    way += Math.hypot(next.x - point.x, next.y - point.y)
  }
  const end = path[path.length - 1].y + half + 1
  const texts = [...calm, ...names].filter((text) => text.y < end)
  const free = path.every(({ x, y }) => texts.every((text) => distanceTo(x, y, text) > half + 1))
  return free ? { path, half } : undefined
}

export const isNearBridge = (x: number, y: number, bridge: Bridge | undefined, distance: number): boolean =>
  !!bridge &&
  // Most of a long pond lies far below the bridge.
  y < bridge.path[bridge.path.length - 1].y + bridge.half + distance &&
  bridge.path.some((point) => Math.hypot(point.x - x, point.y - y) < bridge.half + distance)

/** The colours of a spine: its face, its dark edge and its bands. */
const SPINES = [
  [accentTone(0), accentTone(0.35), tone(1)],
  [tone(0.45), tone(0.3), tone(0.85)],
  [bankTone(0.05), bankTone(0.35), tone(0.1)],
  [fixed('#ed4b24'), fixed('#c23a1a'), fixed('#fffaf0')],
  [tone(0.7), tone(0.5), tone(0.15)],
  [accentTone(0.3), accentTone(0.55), tone(1)],
  [fixed('#fffaf0'), fixed('#d9cfc2'), accentTone(0.1)],
]
/** How thick the books are, in turns. */
const THICK = [6, 8, 5, 7, 9, 6, 7, 5]

/** A footbridge of books that lie side by side: spine colour, dark edge and two bands each. */
export const paintBridge = (bridge: Bridge, ground: Paint, cover: Paint) => {
  const { path, half } = bridge
  const beside = ({ x, y, heading }: Point & { heading: number }, offset: number) =>
    [Math.round(x - Math.sin(heading) * offset), Math.round(y + Math.cos(heading) * offset)] as const
  let book = 0
  let start = 0
  for (const point of path) {
    if (point.way - start >= THICK[book % THICK.length]) {
      start += THICK[book % THICK.length]
      book++
    }
    const thick = THICK[book % THICK.length]
    const [face, edge, band] = SPINES[(book * 3) % SPINES.length]
    const long = half - ((book * 5) % 4) * 0.8
    const at = point.way - start
    for (let offset = -long; offset <= long; offset += 0.5) {
      const [x, y] = beside(point, offset)
      ground(x + 5, y + 10, SHADOW)
      const from = Math.abs(offset)
      const title = Math.abs(at - thick / 2) < 0.8 && from < long * 0.45 && book % 3 !== 1
      const banded = from > long - 3.6 && from < long - 2.2
      cover(x, y, at >= thick - 1.3 ? edge : banded || title ? band : face)
    }
  }
}
