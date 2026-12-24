import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FinishedOnField } from '@/components/FinishedOnField'
import { RatingInput, Stars } from '@/components/Rating'
import { ReadingSessions } from '@/components/ReadingSessions'
import { StatusLabel } from '@/components/StatusLabel'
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
import { Label } from '@/components/ui/label'
import {
  ApiError,
  correctRead,
  deleteRead,
  type FieldErrors,
  finishRead,
  pauseRead,
  rateRead,
  recordPastRead,
  reopenRead,
  resumeRead,
  startRead,
  type Read,
} from '@/lib/api'
import { toFinishedOn } from '@/lib/finished-on'
import { useIsOffline } from '@/lib/connection'
import { formatDate, today } from '@/lib/format'
import { bookQuery, readsQuery, shelfQuery, timerQuery, useIsOwner, useTimer } from '@/lib/queries'
import { useStartTimer, useStopTimer } from '@/lib/timer'

/** What the Owner is asked about in the dialog. */
type Task = DatesTask | { kind: 'delete'; read: Read }
type DatesTask = { kind: 'start' } | { kind: 'record' } | { kind: 'finish' | 'correct'; read: Read }

/** One request of the Owner. It stays after closing, so the dialog keeps its content while it fades out. */
type Dialog = { request: number; task: Task; open: boolean }

/** All Reads of a Book, which the Owner can also change here. */
export function Reads({ bookId, title }: { bookId: number; title: string }) {
  const isOwner = useIsOwner()
  const reads = useQuery(readsQuery(String(bookId)))
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const lastRequest = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  function show(request: number, task: Task, openedBy: Element | null) {
    opener.current = openedBy as HTMLElement | null
    setDialog({ request, task, open: true })
  }

  const ask = (task: Task) => show(++lastRequest.current, task, document.activeElement)

  /** Starts from the current dates, because those on the page may have been corrected elsewhere. Fails if they can't be loaded. */
  async function askForDates(readId: number) {
    const request = ++lastRequest.current
    const openedBy = document.activeElement
    const { data } = await reads.refetch({ throwOnError: true })
    const read = data?.reads.find(({ id }) => id === readId)
    if (read && request === lastRequest.current) show(request, { kind: 'correct', read }, openedBy)
  }

  /** Closes the dialog of one request, but not a later one that was opened while the first was still saving. */
  const close = (request: number) =>
    setDialog((current) => (current?.request === request ? { ...current, open: false } : current))

  if (!reads.data) {
    return (
      reads.isError && (
        <div role="alert" data-pond="calm" className="on-water grid justify-items-start gap-3">
          <p>The reads could not be loaded.</p>
          <Button variant="outline" onClick={() => reads.refetch()}>
            Try again
          </Button>
        </div>
      )
    )
  }
  const list = reads.data.reads
  if (list.length === 0 && !isOwner) return null

  return (
    <section aria-labelledby="reads" data-pond="calm" className="surface-soft p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id="reads" ref={heading} tabIndex={-1} className="text-[clamp(2.5rem,4.4vw,4.25rem)] outline-none">
          Reads
        </h2>
        {isOwner && (
          <div className="flex flex-wrap gap-2">
            <TimerButton bookId={bookId} title={title} />
            <OnlineButton variant="outline" onClick={() => ask({ kind: 'record' })}>
              Add past read
            </OnlineButton>
            {list.every((read) => read.status === 'finished') && (
              <OnlineButton variant="outline" onClick={() => ask({ kind: 'start' })}>
                {list.length > 0 ? 'Read again' : 'Start reading'}
              </OnlineButton>
            )}
          </div>
        )}
      </div>
      {list.length === 0 ? (
        <p className="mt-2">Not started yet.</p>
      ) : (
        <ul className="mt-4 divide-y-2 divide-current/35">
          {list.map((read) => (
            <li key={read.id} className="py-5 last:pb-0">
              <StatusLabel status={read.status} />
              <Dates read={read} />
              {read.status === 'finished' &&
                (isOwner ? (
                  <ReadRating bookId={bookId} read={read} />
                ) : (
                  read.rating && <Stars rating={read.rating} className="mt-1" />
                ))}
              {isOwner && (
                <Controls
                  bookId={bookId}
                  read={read}
                  // Only one Read can be open, and an open one needs its start date.
                  canReopen={read.startedOn !== null && list.every((other) => other.status === 'finished')}
                  ask={ask}
                  askForDates={askForDates}
                />
              )}
              {isOwner && <ReadingSessions bookId={bookId} read={read} />}
            </li>
          ))}
        </ul>
      )}
      <AlertDialog open={dialog?.open ?? false} onOpenChange={() => dialog && close(dialog.request)}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The button that opened the dialog may be gone, for example after deleting the Read.
            const target = opener.current?.isConnected ? opener.current : heading.current
            target?.focus()
          }}
        >
          {dialog &&
            (dialog.task.kind === 'delete' ? (
              <DeleteRead key={dialog.request} bookId={bookId} read={dialog.task.read} close={() => close(dialog.request)} />
            ) : (
              <DatesForm key={dialog.request} bookId={bookId} task={dialog.task} close={() => close(dialog.request)} />
            ))}
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

/** Starts a Timer for the Book, after stopping one that runs for another Book. */
function TimerButton({ bookId, title }: { bookId: number; title: string }) {
  const { data: timer } = useTimer()
  const stopTimer = useStopTimer()
  const start = useStartTimer(bookId)
  // Whether one runs is not known yet.
  if (timer === undefined) return null
  if (timer?.bookId === bookId) return <OnlineButton onClick={() => stopTimer({})}>Stop timer</OnlineButton>

  const begin = () => start.mutate()
  return (
    <>
      {start.isError && <ErrorMessage error={start.error} className="w-full" />}
      <OnlineButton
        onClick={() => {
          if (start.isPending) return
          if (timer) stopTimer({ next: title, onSaved: begin, onDiscarded: begin })
          else begin()
        }}
      >
        Start timer
      </OnlineButton>
    </>
  )
}

function Dates({ read: { startedOn, finishedOn } }: { read: Read }) {
  return (
    <p className="flex flex-wrap gap-x-6">
      {startedOn && (
        <span>
          Started <time dateTime={startedOn}>{formatDate(startedOn)}</time>
        </span>
      )}
      {finishedOn && (
        <span>
          Finished <time dateTime={finishedOn}>{formatDate(finishedOn)}</time>
        </span>
      )}
    </p>
  )
}

function ReadRating({ bookId, read }: { bookId: number; read: Read }) {
  // One after another, so that the last choice wins however fast the arrow keys move through the stars.
  const mutation = useReadMutation(bookId, (rating: number | null) => rateRead(read.id, rating), undefined, `rating-${read.id}`)
  // Shown until it is saved. Kept here, because the mutation reports itself only after the click was drawn.
  const [chosen, setChosen] = useState<number | null>()
  const isOffline = useIsOffline()
  function rate(rating: number | null) {
    setChosen(rating)
    // Only called for the latest choice.
    mutation.mutate(rating, { onSettled: () => setChosen(undefined) })
  }
  return (
    <>
      <RatingInput
        name={`rating-${read.id}`}
        context={read.finishedOn ? `for the read finished ${formatDate(read.finishedOn)}` : ''}
        disabled={isOffline}
        rating={chosen === undefined ? (read.rating ?? null) : chosen}
        onChange={rate}
      />
      {mutation.isError && <ErrorMessage error={mutation.error} className="mt-2" />}
    </>
  )
}

type ControlsProps = {
  bookId: number
  read: Read
  canReopen: boolean
  ask: (task: Task) => void
  askForDates: (readId: number) => Promise<void>
}

function Controls({ bookId, read, canReopen, ask, askForDates }: ControlsProps) {
  const paused = read.status === 'paused'
  const hasTimer = useTimer().data?.readId === read.id
  const stopTimer = useStopTimer()
  const toggle = useReadMutation(bookId, () => (paused ? resumeRead(read.id) : pauseRead(read.id)))
  const reopening = useReadMutation(bookId, () => reopenRead(read.id))
  const editing = useMutation({ mutationFn: () => askForDates(read.id) })

  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        {read.status !== 'finished' && (
          <>
            <OnlineButton
              size="sm"
              onClick={() =>
                hasTimer
                  ? stopTimer({ outcome: 'finish', onDiscarded: () => ask({ kind: 'finish', read }) })
                  : ask({ kind: 'finish', read })
              }
            >
              Finish
            </OnlineButton>
            {/* Not disabled while saving, because that would take the keyboard focus away. */}
            <OnlineButton
              size="sm"
              variant="outline"
              onClick={() => {
                if (hasTimer && !paused) stopTimer({ outcome: 'pause', onDiscarded: () => toggle.mutate() })
                else if (!toggle.isPending) toggle.mutate()
              }}
            >
              {paused ? 'Resume' : 'Pause'}
            </OnlineButton>
          </>
        )}
        {canReopen && (
          <OnlineButton size="sm" variant="outline" onClick={() => !reopening.isPending && reopening.mutate()}>
            Reopen
          </OnlineButton>
        )}
        <OnlineButton size="sm" variant="outline" onClick={() => !editing.isPending && editing.mutate()}>
          Edit dates
        </OnlineButton>
        <OnlineButton size="sm" variant="outline" onClick={() => ask({ kind: 'delete', read })}>
          Delete
        </OnlineButton>
      </div>
      {editing.isError && (
        <p role="alert" className="problem mt-2 text-sm">
          The current dates could not be loaded. Try again.
        </p>
      )}
      {toggle.isError && <ErrorMessage error={toggle.error} className="mt-2" />}
      {reopening.isError && <ErrorMessage error={reopening.error} className="mt-2" />}
    </>
  )
}

const titles = { start: 'Start reading', record: 'Add a past read', finish: 'Finish this read', correct: 'Edit dates' }
const descriptions = {
  start: 'When did you start this book?',
  record: 'For a book you read before. The start date is optional.',
  finish: 'When did you finish this book?',
  correct: 'Correct when you read this book.',
}

const submitLabels = { start: 'Start', record: 'Add read', finish: 'Finish', correct: 'Save dates' }

function DatesForm({ bookId, task, close }: { bookId: number; task: DatesTask; close: () => void }) {
  const read = 'read' in task ? task.read : null
  const [startedOn, setStartedOn] = useState(() => (task.kind === 'record' ? '' : read ? (read.startedOn ?? '') : today()))
  const [finishedOn, setFinishedOn] = useState(() => toFinishedOn(task.kind === 'finish' ? today() : (read?.finishedOn ?? null)))
  const [incomplete, setIncomplete] = useState<FieldErrors>({})
  // A past read may lack its start date, both when it is recorded and when it is corrected.
  const startOptional = task.kind === 'record' || (task.kind === 'correct' && task.read.startedOn === null)
  const mutation = useReadMutation(
    bookId,
    () => {
      if (task.kind === 'start') return startRead(bookId, startedOn)
      if (task.kind === 'finish') return finishRead(task.read.id, finishedOn.text)
      const dates = { startedOn: showsStart ? startedOn : null, finishedOn: showsFinish ? finishedOn.text : null }
      return task.kind === 'record' ? recordPastRead(bookId, dates) : correctRead(task.read.id, dates)
    },
    close,
  )
  const errors: FieldErrors = { ...(mutation.error instanceof ApiError ? mutation.error.fieldErrors : {}), ...incomplete }
  // Who only knows the year does not know when it began.
  const showsStart = task.kind !== 'finish' && !finishedOn.onlyYear
  // The error covers a Read that was finished elsewhere after the form was opened.
  const showsFinish = task.kind === 'record' || finishedOn.text !== '' || read?.finishedOn != null || !!errors.finishedOn

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // A half-typed date looks empty, which would silently save a read without its optional start date.
    const start = event.currentTarget.elements.namedItem('startedOn') as HTMLInputElement | null
    if (start?.validity.badInput) setIncomplete({ startedOn: 'Enter a complete date, or leave it empty.' })
    else mutation.mutate()
  }

  function forgetErrors() {
    setIncomplete({})
    if (!mutation.isPending) mutation.reset()
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <AlertDialogHeader>
        <AlertDialogTitle>{titles[task.kind]}</AlertDialogTitle>
        <AlertDialogDescription>{descriptions[task.kind]}</AlertDialogDescription>
      </AlertDialogHeader>
      {showsStart && (
        <DateField
          id="startedOn"
          label={startOptional ? 'Started on (optional)' : 'Started on'}
          optional={startOptional}
          value={startedOn}
          error={errors.startedOn}
          onChange={(value) => {
            setStartedOn(value)
            forgetErrors()
          }}
        />
      )}
      {showsFinish && (
        <FinishedOnField
          id="finishedOn"
          value={finishedOn}
          mayBeYear={task.kind !== 'finish'}
          error={errors.finishedOn}
          onChange={(value) => {
            setFinishedOn(value)
            forgetErrors()
          }}
        />
      )}
      {mutation.isError && Object.keys(errors).length === 0 && <ErrorMessage error={mutation.error} />}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button type="submit" disabled={mutation.isPending}>
          {submitLabels[task.kind]}
        </Button>
      </AlertDialogFooter>
    </form>
  )
}

type DateFieldProps = {
  id: string
  label: string
  value: string
  error?: string
  optional?: boolean
  onChange: (value: string) => void
}

function DateField({ id, label, value, error, optional, onChange }: DateFieldProps) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={id}
        type="date"
        required={!optional}
        max={today()}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="problem">
          {error}
        </p>
      )}
    </div>
  )
}

function DeleteRead({ bookId, read, close }: { bookId: number; read: Read; close: () => void }) {
  const hasTimer = useTimer().data?.readId === read.id
  const mutation = useReadMutation(bookId, () => deleteRead(read.id, hasTimer), close)

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete this read?</AlertDialogTitle>
        <AlertDialogDescription>
          {read.startedOn ? `The read you started on ${formatDate(read.startedOn)}` : 'This read'} is deleted for good, along with
          its reading sessions. The book stays on the shelf.
          {hasTimer && ' Its timer is running, and that time is lost as well.'}
        </AlertDialogDescription>
        {mutation.isError && <ErrorMessage error={mutation.error} />}
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Keep read</AlertDialogCancel>
        <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          Delete read
        </Button>
      </AlertDialogFooter>
    </>
  )
}

/** Saves a change to a Read and refreshes everything that shows it before calling [onDone]. */
function useReadMutation<T = void>(bookId: number, save: (input: T) => Promise<void>, onDone?: () => void, scope?: string) {
  const queryClient = useQueryClient()
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: bookQuery(String(bookId)).queryKey }),
      queryClient.invalidateQueries({ queryKey: shelfQuery.queryKey }),
      queryClient.invalidateQueries({ queryKey: timerQuery.queryKey }),
    ])
  return useMutation({
    mutationFn: save,
    // Mutations of the same scope wait for each other.
    scope: scope ? { id: scope } : undefined,
    onSuccess: async () => {
      await refresh()
      onDone?.()
    },
    // The server may have refused because the Read was changed elsewhere in the meantime.
    onError: (error) => {
      if (error instanceof ApiError) void refresh()
    },
  })
}

function ErrorMessage({ error, className = '' }: { error: Error; className?: string }) {
  return (
    <p role="alert" className={`problem ${className}`}>
      {errorText(error)}
    </p>
  )
}

function errorText(error: Error): string {
  const status = error instanceof ApiError ? error.status : null
  if (status === 401) return 'Your session has ended. Log in again in another tab, then try again.'
  if (status === 404) return 'This is no longer on the shelf.'
  if (status === 409) return 'This does not fit the current state of the reads. They may have changed in another tab.'
  return 'Saving failed. Check your connection and try again.'
}
