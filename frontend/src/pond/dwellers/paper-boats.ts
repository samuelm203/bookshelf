import { isNear, type Point } from '../geometry'
import { fixed, tone } from '../palette'
import type { PondLayout } from '../pond-layout'
import { type Dweller, type Moment, type Paint, SHADOW } from './dweller'

/** By letter in the drawing: white paper, its shaded side and lines of print. */
const COLOURS: Record<string, number> = { w: fixed('#fffaf0'), s: fixed('#cfc4b6'), l: fixed('#8d8175') }
const WAKE = tone(0.4)
const BOAT = [
  '..........w..........',
  '.........wws.........',
  '........wwwss........',
  '.......wllwsss.......',
  '......wwwwwssss......',
  'w....wllllwsssss....s',
  'www.wwwwwwwssssss.sss',
  '.wwwwwwwwwwwwwwwwsss.',
  '..wwllllllwllllwwss..',
  '...wwwwwwwwwwwwwss...',
  '....wllllwlllwwss....',
]

/** One boat for this many rows of the pond. */
const ROWS_PER_BOAT = 130
const MOST_BOATS = 20

type Boat = Point & { phase: number; way: 1 | -1 }

/** Paper boats folded from printed pages. They drift across the pond and turn round before a text. */
export class PaperBoats implements Dweller {
  private readonly layout: PondLayout
  private readonly boats: Boat[] = []

  /** Boats of an earlier layout stay where they are, unless a text is there now. */
  constructor(layout: PondLayout, random: () => number, earlier?: PaperBoats) {
    this.layout = layout
    const { width, height, top } = layout
    const count = Math.max(2, Math.min(MOST_BOATS, Math.round(height / ROWS_PER_BOAT)))
    for (let index = 0; index < count; index++) {
      const boat = earlier?.boats[index]
      if (boat && boat.y < height && !this.isBlocked(boat.x, boat.y)) {
        this.boats.push(boat)
        continue
      }
      for (let attempt = 0; attempt < 40; attempt++) {
        const x = random() * width
        const y = top + 34 + (index + random()) * ROWS_PER_BOAT
        if (y > height - 26 || this.isBlocked(x, y)) continue
        this.boats.push({ x, y, phase: random() * 6, way: index % 2 ? -1 : 1 })
        break
      }
    }
  }

  /** Whether a boat would touch a text here. */
  private isBlocked(x: number, y: number) {
    return isNear(x, y, this.layout.calm, 24)
  }

  advance({ seconds, time, koi }: Moment) {
    for (const boat of this.boats) {
      const pushed = koi.some((body) => body.some((p) => Math.hypot(p.x - boat.x, p.y - boat.y) < 14))
      const step = seconds * boat.way * (pushed ? 9 : 2.6 + Math.sin(time * 0.4 + boat.phase))
      if (this.isBlocked(boat.x + step, boat.y)) boat.way = boat.way > 0 ? -1 : 1
      else boat.x += step
      const { width } = this.layout
      if (boat.x > width + 16) boat.x = -16
      if (boat.x < -16) boat.x = width + 16
    }
  }

  draw(paint: Paint, time: number) {
    for (const { x, y, phase, way } of this.boats) {
      const left = Math.round(x) - 10
      const top = Math.round(y + Math.sin(time * 1.3 + phase) * 1.4) - 6
      const plot = (dx: number, dy: number, colour: number) => paint(left + (way > 0 ? dx : 20 - dx), top + dy, colour)
      for (let dx = 3; dx < 19; dx++) for (let dy = 11; dy < 14; dy++) plot(dx, dy, SHADOW)
      BOAT.forEach((row, dy) => [...row].forEach((c, dx) => c !== '.' && plot(dx, dy, COLOURS[c])))
      for (let i = 0; i < 9; i++) if ((i + Math.floor(time * 3)) % 3) plot(-3 - i, 9 + Math.round(i / 3), WAKE)
    }
  }
}
