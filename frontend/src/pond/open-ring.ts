import type { Point } from './geometry'

/** How long the ring grows, in ms. */
const DURATION = 900

/** How far the smaller rings are behind the first, in pixels of the ring. */
const RINGS = [0, 14, 30]

/** Draws a ring that runs over the window from a point, in px, and fades. */
export function drawRing({ x, y }: Point) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return
  const pixel = Math.max(2, Math.round(innerWidth / 480)) * 2
  canvas.width = Math.ceil(innerWidth / pixel)
  canvas.height = Math.ceil(innerHeight / pixel)
  canvas.ariaHidden = 'true'
  canvas.className = 'ring-on-water'
  document.body.append(canvas)
  context.fillStyle = getComputedStyle(document.body).color
  const reach = Math.max(canvas.width, canvas.height) * 0.75

  let start: number | undefined
  const grow = (now: number) => {
    start ??= now
    const share = Math.min(1, (now - start) / DURATION)
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.globalAlpha = 0.75 * (1 - share)
    for (const behind of RINGS) {
      const radius = reach * share - behind
      const size = behind ? 1 : 2
      const dots = Math.max(0, Math.round(radius * 6.3))
      for (let dot = 0; dot < dots; dot++) {
        const angle = (dot / dots) * Math.PI * 2
        context.fillRect(Math.round(x / pixel + Math.cos(angle) * radius), Math.round(y / pixel + Math.sin(angle) * radius), size, size)
      }
    }
    if (share < 1) requestAnimationFrame(grow)
    else canvas.remove()
  }
  requestAnimationFrame(grow)
}
