import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { scan, type CameraControls } from '@/lib/camera'
import { isIsbnBarcode } from '@/lib/isbn'

const instruction = 'Hold the barcode on the back of the book into the picture.'

/** How long the camera may see no barcode before there is a tip, in ms. */
const PATIENCE = 8000

type ScannerProps = {
  onScan: (isbn: string) => void
  onClose: () => void
  /** The Owner would rather type the ISBN. */
  onType: () => void
}

/** Shows the camera and reports the ISBN of each Book whose barcode it sees. */
export function Scanner({ onScan, onClose, onType }: ScannerProps) {
  const video = useRef<HTMLVideoElement>(null)
  const report = useRef(onScan)
  useEffect(() => {
    report.current = onScan
  })
  const [problem, setProblem] = useState<string | null>(null)
  const [hint, setHint] = useState(instruction)
  const [controls, setControls] = useState<CameraControls | null>(null)
  const [isLit, setIsLit] = useState(false)
  const [isCloser, setIsCloser] = useState(false)
  // Counts the barcodes, so that each one starts the wait for the next anew.
  const [seen, setSeen] = useState(0)
  const [isStuck, setIsStuck] = useState(false)

  useEffect(() => {
    if (!controls) return
    const timer = setTimeout(() => setIsStuck(true), PATIENCE)
    return () => clearTimeout(timer)
  }, [controls, seen])

  useEffect(() => {
    if (!video.current) return
    const stop = new AbortController()
    const onBarcode = (barcode: string) => {
      setSeen((count) => count + 1)
      setIsStuck(false)
      if (isIsbnBarcode(barcode)) {
        // Not every device can.
        navigator.vibrate?.(60)
        setHint(instruction)
        report.current(barcode)
      } else {
        setHint('This is not the barcode of a book. Look for one that starts with 978 or 979.')
      }
    }
    scan({ video: video.current, stop: stop.signal, onReady: setControls, onBarcode }).catch((error: unknown) => !stop.signal.aborted && setProblem(cameraProblem(error)))
    return () => stop.abort()
  }, [])

  return (
    <div className="mt-5 grid justify-items-start gap-3">
      {problem ? (
        <p role="alert" className="problem">
          {problem}
        </p>
      ) : (
        <>
          <div className="relative w-full max-w-md">
            <video ref={video} muted playsInline aria-label="Camera" className="aspect-4/3 w-full bg-black object-cover" />
            <div aria-hidden className="border-vivid pointer-events-none absolute inset-x-[12%] inset-y-[28%] border-4" />
          </div>
          <p role="status" className="text-sm">
            {isStuck
              ? `Nothing found yet. Hold the book a hand's width away, flat and without glare${controls?.setLight ? ', or turn on the light' : ''}.`
              : hint}
          </p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {!problem && controls?.setLight && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => controls.setLight?.(!isLit).then(() => setIsLit(!isLit), () => {})}
          >
            {isLit ? 'Turn off the light' : 'Turn on the light'}
          </Button>
        )}
        {!problem && controls?.setCloser && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => controls.setCloser?.(!isCloser).then(() => setIsCloser(!isCloser), () => {})}
          >
            {isCloser ? 'Zoom out' : 'Zoom in'}
          </Button>
        )}
        {(problem || isStuck) && (
          <Button type="button" variant="outline" size="sm" onClick={onType}>
            Type the ISBN
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          {problem ? 'Close' : 'Close camera'}
        </Button>
      </div>
    </div>
  )
}

function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError')
    return 'The camera is not allowed. Allow it in the settings of your browser, or search by title.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'There is no camera here. Search by title or type the ISBN.'
  if (name === 'NotReadableError') return 'The camera is in use elsewhere. Close the other app and try again.'
  return 'The scanner could not be started. Search by title or type the ISBN.'
}
