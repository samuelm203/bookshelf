/** How far something is, from 0 to 100. The number itself has to stand next to it. */
export function ProgressBar({ percentage }: { percentage: number }) {
  return (
    <div aria-hidden className="h-7 w-full max-w-2xl border-3">
      <div className="bg-vivid h-full" style={{ width: `${percentage}%` }} />
    </div>
  )
}
