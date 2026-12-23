import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router'
import { RatingInput } from '@/components/Rating'
import { Field, MinutesField, ReachedField, type Unit } from '@/components/SessionFields'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { OnlineButton } from '@/components/OnlineButton'
import { Input } from '@/components/ui/input'
import { ApiError, discardTimer, stopTimer, type Timer } from '@/lib/api'
import { formatClock, formatDate, formatMinutes, today } from '@/lib/format'
import { useTimer } from '@/lib/queries'
import { elapsedSeconds, StopTimerContext, useEverySecond, useRefreshTimer, type StopRequest } from '@/lib/timer'

/** One request to stop the Timer. It stays after closing, so the dialog keeps its content while it fades out. */
type Stopping = { number: number; request: StopRequest; timer: Timer; minutes: number; open: boolean }

/** Shows the running Timer below every page, and lets everything inside stop it. */
export function WithTimer({ children }: { children: ReactNode }) {
  const { data: timer, dataUpdatedAt } = useTimer()
  const [stopping, setStopping] = useState<Stopping | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  function stop(request: StopRequest) {
    if (!timer) return
    opener.current = document.activeElement as HTMLElement | null
    // The time stands still while the Owner fills in the dialog.
    const minutes = Math.max(1, Math.round(elapsedSeconds(timer, dataUpdatedAt) / 60))
    setStopping({ number: (stopping?.number ?? 0) + 1, request, timer, minutes, open: true })
  }

  const close = () => setStopping((current) => current && { ...current, open: false })

  return (
    <StopTimerContext value={stop}>
      {children}
      {timer && <Bar timer={timer} learnedAt={dataUpdatedAt} onStop={() => stop({})} />}
      <AlertDialog open={stopping?.open ?? false} onOpenChange={close}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The bar is gone with its button once the Timer was stopped.
            if (opener.current?.isConnected) opener.current.focus()
          }}
        >
          {stopping && <StopForm key={stopping.number} {...stopping} close={close} />}
        </AlertDialogContent>
      </AlertDialog>
    </StopTimerContext>
  )
}

function Bar({ timer, learnedAt, onStop }: { timer: Timer; learnedAt: number; onStop: () => void }) {
  useEverySecond()
  return (
    <section
      aria-label="Running timer"
      className="surface-soft sticky bottom-0 z-40 flex items-center gap-x-4 border-t-3 px-[max(1rem,3vw)] pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <Link
        to={`/books/${timer.bookId}`}
        className="flex min-h-11 min-w-0 flex-1 items-center underline decoration-2 underline-offset-4 hover:decoration-4"
      >
        <span className="truncate">{timer.title}</span>
      </Link>
      <span role="timer" className="font-heading text-3xl leading-none font-bold tabular-nums">
        {formatClock(elapsedSeconds(timer, learnedAt))}
      </span>
      <OnlineButton size="sm" onClick={onStop}>
        Stop
      </OnlineButton>
    </section>
  )
}

const MOST_MINUTES = 24 * 60

function StopForm({ request, timer, minutes, close }: Stopping & { close: () => void }) {
  const isFinishing = request.outcome === 'finish'
  const [entries, setEntries] = useState(() => {
    const unit: Unit =
      timer.pageCount === null && (isFinishing || (timer.page === null && timer.percentage !== null)) ? 'percentage' : 'page'
    return {
      date: timer.date,
      unit,
      reached: isFinishing ? String(unit === 'page' ? timer.pageCount : 100) : '',
      // Nobody reads that long, so the Timer was forgotten.
      minutes: minutes > MOST_MINUTES ? '' : String(minutes),
    }
  })
  const [finishes, setFinishes] = useState(false)
  const [rating, setRating] = useState<number | null>(null)
  const [isDiscarding, setIsDiscarding] = useState(false)
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  const refresh = useRefreshTimer()

  const isAtEnd = Number(entries.reached) === (entries.unit === 'page' ? timer.pageCount : 100) && entries.reached !== ''
  const offersFinish = isAtEnd && !isFinishing
  const outcome = isFinishing || (offersFinish && finishes) ? 'finish' : (request.outcome ?? null)

  const saving = useMutation({
    mutationFn: () => {
      const reached = entries.reached === '' ? null : Number(entries.reached)
      const session = {
        date: entries.date,
        page: entries.unit === 'page' ? reached : null,
        percentage: entries.unit === 'percentage' ? reached : null,
        minutes: entries.minutes === '' ? null : Number(entries.minutes),
      }
      return stopTimer(timer.id, { session, outcome, rating: outcome === 'finish' ? rating : null })
    },
    onSuccess: () => finish(request.onSaved),
    // It may have been stopped elsewhere in the meantime.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 404) void refresh()
    },
  })
  const discarding = useMutation({ mutationFn: () => discardTimer(timer.id), onSuccess: () => finish(request.onDiscarded) })
  const isPending = saving.isPending || discarding.isPending
  const errors = saving.error instanceof ApiError ? saving.error.fieldErrors : {}

  async function finish(next?: () => void) {
    await refresh()
    close()
    next?.()
  }

  useEffect(() => {
    if (saving.error) form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
  }, [saving.error])

  function change(changes: Partial<typeof entries>) {
    setEntries({ ...entries, ...changes })
    // An earlier error may not apply to the new entries.
    if (!saving.isPending) saving.reset()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!isPending) saving.mutate()
  }

  if (isDiscarding) {
    return (
      <>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard this time?</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            {formatMinutes(minutes)} with “{timer.title}” are not saved. The read itself stays.
          </AlertDialogDescription>
          {discarding.isError && (
            <p role="alert" className="problem">
              {errorText(discarding.error)}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" autoFocus onClick={() => setIsDiscarding(false)}>
            Back
          </Button>
          <Button disabled={isPending} onClick={() => discarding.mutate()}>
            Discard time
          </Button>
        </AlertDialogFooter>
      </>
    )
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="grid gap-4">
      <AlertDialogHeader>
        <AlertDialogTitle>
          {isFinishing ? 'Stop and finish' : request.outcome === 'pause' ? 'Stop and pause' : 'Stop the timer'}
        </AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">
          {minutes > MOST_MINUTES
            ? `The timer for “${timer.title}” has been running since ${formatDate(timer.date)}. How long did you read?`
            : `You read “${timer.title}” for ${formatMinutes(minutes)}. How far did you get?`}
          {request.next && ` The timer for “${request.next}” starts afterwards.`}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <div className="grid gap-2">
        <ReachedField
          id={id}
          autoFocus
          value={entries}
          error={errors.page ?? errors.percentage}
          disabled={isPending}
          onChange={change}
        />
        <LastPosition timer={timer} />
      </div>
      {offersFinish && (
        <label className="flex min-h-11 w-fit items-center gap-3">
          <input
            type="checkbox"
            checked={finishes}
            disabled={isPending}
            onChange={(event) => setFinishes(event.target.checked)}
            className="size-6 accent-current"
          />
          Finish this read
        </label>
      )}
      {outcome === 'finish' && (
        <div>
          <p>Rating (optional)</p>
          <RatingInput
            name={`${id}-rating`}
            context={`of ${timer.title}`}
            rating={rating}
            disabled={isPending}
            onChange={setRating}
          />
        </div>
      )}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <MinutesField
          id={id}
          value={entries.minutes}
          error={errors.minutes}
          disabled={isPending}
          onChange={(value) => change({ minutes: value })}
        />
        <Field id={`${id}-date`} label="Date" error={errors.date}>
          <Input
            id={`${id}-date`}
            type="date"
            required
            max={today()}
            value={entries.date}
            readOnly={isPending}
            onChange={(event) => change({ date: event.target.value })}
            aria-invalid={!!errors.date}
            aria-describedby={errors.date ? `${id}-date-error` : undefined}
          />
        </Field>
      </div>
      {saving.isError && Object.keys(errors).length === 0 && (
        <p role="alert" className="problem">
          {errorText(saving.error)}
        </p>
      )}
      <AlertDialogFooter>
        <Button type="button" variant="ghost" disabled={isPending} onClick={() => setIsDiscarding(true)}>
          Discard
        </Button>
        <AlertDialogCancel>Keep running</AlertDialogCancel>
        <Button type="submit" disabled={isPending}>
          Save
        </Button>
      </AlertDialogFooter>
    </form>
  )
}

function LastPosition({ timer: { page, percentage, pageCount } }: { timer: Timer }) {
  if (page === null && percentage === null) return pageCount && <p className="text-sm">The book has {pageCount} pages.</p>
  return (
    <p className="text-sm">
      Last time: {page !== null ? `page ${page}` : `${percentage}%`}
      {page !== null && pageCount !== null && ` of ${pageCount}`}
    </p>
  )
}

function errorText(error: Error): string {
  const status = error instanceof ApiError ? error.status : null
  if (status === 401) return 'Your session has ended. Log in again in another tab, then save.'
  if (status === 404) return 'This timer is no longer running. It was stopped elsewhere.'
  return 'Saving failed. Check your connection and try again.'
}
