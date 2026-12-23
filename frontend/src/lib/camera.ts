/** Time between two looks at the picture, in ms. */
const PAUSE = 120

/** How long a barcode has to be out of sight before it counts as scanned again, in ms. */
const OUT_OF_SIGHT = 2000

/** Longest side of the pictures that are searched for barcodes. */
const PICTURE_SIZE = 1280

/**
 * Shows the back camera in a video element and reports each barcode that comes into view once. Rejects if there is no
 * camera or the Owner does not allow it.
 */
export async function scan(video: HTMLVideoElement, stop: AbortSignal, onBarcode: (barcode: string) => void): Promise<void> {
  if (!navigator.mediaDevices) throw new DOMException('There is no camera.', 'NotFoundError')
  // Loaded only here, because it is large.
  const reader = import('@/lib/barcodes')
  // Handled below, after the camera.
  reader.catch(() => {})
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment', width: { ideal: PICTURE_SIZE }, height: { ideal: 720 } },
  })
  const release = () => stream.getTracks().forEach((track) => track.stop())
  if (stop.aborted) return release()
  stop.addEventListener('abort', release)
  try {
    video.srcObject = stream
    await video.play()
    const { readBarcode } = await reader
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    let last = { barcode: '', seen: 0 }
    while (!stop.aborted) {
      const { videoWidth, videoHeight } = video
      if (videoWidth && videoHeight) {
        const scale = Math.min(1, PICTURE_SIZE / Math.max(videoWidth, videoHeight))
        canvas.width = Math.round(videoWidth * scale)
        canvas.height = Math.round(videoHeight * scale)
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        const barcode = await readBarcode(context.getImageData(0, 0, canvas.width, canvas.height))
        if (barcode && !stop.aborted) {
          const isNew = barcode !== last.barcode || performance.now() - last.seen > OUT_OF_SIGHT
          last = { barcode, seen: performance.now() }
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
