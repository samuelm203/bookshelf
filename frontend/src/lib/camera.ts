import { isIsbnBarcode } from '@/lib/isbn'

/** Time between two looks at the picture, in ms. */
const PAUSE = 100

/** How long a barcode has to be out of sight before it counts as scanned again, in ms. */
const OUT_OF_SIGHT = 2000

/** Longest side of the pictures that are searched for barcodes. */
const PICTURE_SIZE = 1280

/** The middle of the picture that is looked at in full detail, as shares of its width and height. */
const MIDDLE = { width: 2 / 3, height: 2 / 3 }

/** How much closer the zoom gets, if the camera can. */
const CLOSER = 2

const wanted: MediaTrackConstraints = { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }

// TypeScript does not know these, because not every browser has them.
type Abilities = { focusMode?: string[]; torch?: boolean; zoom?: { min: number; max: number } }
type Setting = { focusMode?: string; torch?: boolean; zoom?: number }

/** What the Owner can change about the camera. Missing is what this device or browser cannot do. */
export type CameraControls = {
  setLight?: (isOn: boolean) => Promise<void>
  setCloser?: (isCloser: boolean) => Promise<void>
}

type Scan = {
  video: HTMLVideoElement
  stop: AbortSignal
  onReady: (controls: CameraControls) => void
  onBarcode: (barcode: string) => void
}

/**
 * Shows the back camera in a video element and reports each barcode that comes into view once. Rejects if there is no
 * camera or the Owner does not allow it.
 */
export async function scan({ video, stop, onReady, onBarcode }: Scan): Promise<void> {
  if (!navigator.mediaDevices) throw new DOMException('There is no camera.', 'NotFoundError')
  // Loaded only here, because it is large.
  const reader = import('@/lib/barcodes')
  // Handled below, after the camera.
  reader.catch(() => {})
  const stream = await navigator.mediaDevices.getUserMedia({ video: wanted })
  const release = () => stream.getTracks().forEach((track) => track.stop())
  if (stop.aborted) return release()
  stop.addEventListener('abort', release)
  try {
    video.srcObject = stream
    await video.play()
    onReady(await prepare(stream.getVideoTracks()[0]))
    const { readBarcodes } = await reader
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const lastSeen = new Map<string, number>()
    for (let look = 0; !stop.aborted; look++) {
      if (video.videoWidth && video.videoHeight) {
        // Small barcodes need the detail, and those held next to the frame the whole picture.
        const picture = take(video, look % 2 === 0 ? MIDDLE : { width: 1, height: 1 }, canvas, context)
        const barcodes = await readBarcodes(picture)
        // Next to the barcode of the Book there may be the one of a price tag.
        const barcode = barcodes.find(isIsbnBarcode) ?? barcodes.at(0)
        if (barcode && !stop.aborted) {
          const now = performance.now()
          const isNew = now - (lastSeen.get(barcode) ?? -Infinity) > OUT_OF_SIGHT
          lastSeen.set(barcode, now)
          if (isNew) onBarcode(barcode)
        }
      }
      await new Promise((resolve) => setTimeout(resolve, PAUSE))
    }
  } catch (error) {
    // Closing the scanner interrupts whatever was going on.
    if (!stop.aborted) throw error
  } finally {
    release()
  }
}

/** Keeps the camera in focus, and finds out what else it can do. */
async function prepare(track: MediaStreamTrack): Promise<CameraControls> {
  // Firefox does not have this for every kind of track.
  const abilities = (track.getCapabilities?.() ?? {}) as Abilities
  const setting: Setting = {}
  // Every call replaces what was asked for before, so all of it is repeated.
  const apply = (changes: Setting) => {
    Object.assign(setting, changes)
    const advanced = Object.entries(setting).map(([name, value]) => ({ [name]: value }))
    return track.applyConstraints({ ...wanted, advanced } as MediaTrackConstraints)
  }
  if (abilities.focusMode?.includes('continuous')) {
    // Without it the camera still works.
    await apply({ focusMode: 'continuous' }).catch(() => {})
  }
  const { zoom } = abilities
  const normal = Math.max(1, zoom?.min ?? 1)
  return {
    setLight: abilities.torch ? (torch) => apply({ torch }) : undefined,
    setCloser:
      zoom && zoom.max > normal
        ? (isCloser) => apply({ zoom: isCloser ? Math.min(zoom.max, normal * CLOSER) : normal })
        : undefined,
  }
}

/** The middle of what the camera shows, as large as the share says. */
function take(
  video: HTMLVideoElement,
  share: { width: number; height: number },
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
): ImageData {
  const width = video.videoWidth * share.width
  const height = video.videoHeight * share.height
  const scale = Math.min(1, PICTURE_SIZE / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const left = (video.videoWidth - width) / 2
  const top = (video.videoHeight - height) / 2
  context.drawImage(video, left, top, width, height, 0, 0, canvas.width, canvas.height)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}
