import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { SessionForm } from '@/components/SessionForm'
import { WaitingEntries } from '@/components/WaitingEntries'
import { ProgressBar } from '@/components/ProgressBar'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { OnlineButton } from '@/components/OnlineButton'
import {
  ApiError,
  editReadingSession,
  removeReadingSession,
  type Read,
  type ReadingSession,
} from '@/lib/api'
import { formatDate, formatMinutes, formatRoughly } from '@/lib/format'
import { bookQuery, readingSessionsQuery } from '@/lib/queries'
import { saveOrKeep, useWaiting } from '@/lib/waiting'

/** Which form is open: none, the one for a new session, or the one that corrects a session. */
type Form = null | 'add' | ReadingSession

/** The progress of a Read and its Reading Sessions. Only for the Owner. */
export function ReadingSessions({ bookId, read }: { bookId: number; read: Read }) {
  const sessions = useQuery(readingSessionsQuery(bookId, read.id))
  const book = useQuery(bookQuery(String(bookId))).data
  const waiting = useWaiting().filter(({ entry }) => entry.kind === 'session' && entry.readId === read.id)
  const [form, setForm] = useState<Form>(null)
  const [listOpen, setListOpen] = useState(false)
  const summary = useRef<HTMLElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  // Once a form was closed, the focus goes back to the button that opened it.
  const returnFocus = useRef(false)

  useEffect(() => {
    if (form !== null || !returnFocus.current) return
    returnFocus.current = false
    const target = opener.current?.isConnected ? opener.current : (addButton.current ?? summary.current)
    target?.focus()
  }, [form])

  function open(next: Exclude<Form, null>) {
    opener.current = document.activeElement as HTMLElement | null
    setForm(next)
  }

  const opened = form
  function close() {
    returnFocus.current = true
    // A save that answers late must not close a form that was opened since.
    setForm((current) => (current === opened ? null : current))
  }

  /** Starts from what the server has now, because the session may have been corrected elsewhere. */
  const edit = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await sessions.refetch({ throwOnError: true })
      const session = data?.sessions.find((candidate) => candidate.id === id)
      if (session) open(session)
    },
  })

  if (!sessions.data) {
    return (
      sessions.isError && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="problem">{loadError(sessions.error)}</p>
          <Button variant="outline" size="sm" onClick={() => sessions.refetch()}>
            Try again
          </Button>
        </div>
      )
    )
  }
  const { sessions: list, minutesLeft } = sessions.data
  const latest = list.at(0)
  const progress = latest?.percentage ?? latest?.atPercentage
  const canAdd = read.status !== 'finished'

  return (
    <div className="mt-4 grid gap-3">
      {latest && (
        <p>
          <span className="font-heading mr-2 text-3xl leading-none font-bold">{capitalised(positionText(latest))}</span>{' '}
          <span className="text-sm">
            as of <time dateTime={latest.date}>{formatDate(latest.date)}</time>
          </span>
        </p>
      )}
      {read.status !== 'finished' && progress != null && <ProgressBar percentage={progress} />}
      {minutesLeft !== null && minutesLeft > 0 && <p className="text-sm">About {formatRoughly(minutesLeft)} left to read.</p>}
      {form === 'add' || (form && list.some(({ id }) => id === form.id)) ? (
        <SessionForm
          key={form === 'add' ? 'add' : form.id}
          bookId={bookId}
          read={read}
          session={form === 'add' ? null : form}
          unit={latest?.percentage != null ? 'percentage' : 'page'}
          save={(details) =>
            form === 'add'
              ? saveOrKeep({ kind: 'session', bookId, readId: read.id, details }, book?.title ?? '', {
                  startedOn: read.startedOn ?? null,
                  pageCount: book?.pageCount ?? null,
                })
              : editReadingSession(read.id, form.id, details)
          }
          close={close}
        />
      ) : (
        canAdd && (
          <Button ref={addButton} size="sm" variant="outline" className="justify-self-start" onClick={() => open('add')}>
            Log reading
          </Button>
        )
      )}
      <WaitingEntries entries={waiting} isOwner />
      {list.length > 0 && (
        <details open={listOpen} onToggle={(event) => setListOpen(event.currentTarget.open)}>
          <summary
            ref={summary}
            className="flex min-h-11 w-fit items-center underline decoration-2 underline-offset-4 hover:decoration-4"
          >
            {list.length === 1 ? '1 reading session' : `${list.length} reading sessions`}
          </summary>
          <ul className="mt-2 divide-y-2 divide-current/35">
            {list.map((session) => (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm">
                <div>
                  <p>
                    <time dateTime={session.date}>{formatDate(session.date)}</time>
                  </p>
                  <p>
                    {capitalised(positionText(session))}
                    {session.pagesRead !== null && ` · ${pagesText(session.pagesRead)}`}
                    {session.minutes !== null && ` · ${formatMinutes(session.minutes)}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <OnlineButton
                    size="sm"
                    variant="outline"
                    aria-label={`Edit reading session from ${formatDate(session.date)}`}
                    // One form at a time, so that nothing typed is thrown away.
                    disabled={form !== null}
                    onClick={() => !edit.isPending && edit.mutate(session.id)}
                  >
                    Edit
                  </OnlineButton>
                  <DeleteSession
                    bookId={bookId}
                    readId={read.id}
                    session={session}
                    onRemoved={() => (addButton.current ?? summary.current)?.focus()}
                  />
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      {edit.isError && (
        <p role="alert" className="problem">
          {loadError(edit.error)}
        </p>
      )}
    </div>
  )
}

/** What was entered comes first, followed by what the page count makes of it. */
function positionText({ page, percentage, atPage, atPercentage }: ReadingSession): string {
  if (page !== null) return atPercentage === null ? `page ${page}` : `page ${page} · ${atPercentage}%`
  return atPage === null ? `${percentage}%` : `${percentage}% · page ${atPage}`
}

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function pagesText(pages: number): string {
  const count = Math.abs(pages)
  return `${count} ${count === 1 ? 'page' : 'pages'} ${pages < 0 ? 'back' : 'read'}`
}

const statusOf = (error: Error) => (error instanceof ApiError ? error.status : null)

const loadError = (error: Error) =>
  statusOf(error) === 401
    ? 'Your session has ended. Log in again to see your reading sessions.'
    : 'The reading sessions could not be loaded.'

type DeleteProps = { bookId: number; readId: number; session: ReadingSession; onRemoved: () => void }

function DeleteSession({ bookId, readId, session, onRemoved }: DeleteProps) {
  const [open, setOpen] = useState(false)
  const removed = useRef(false)
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: () => removeReadingSession(readId, session.id),
    onSuccess: async () => {
      removed.current = true
      // Not awaited before closing: the refreshed list no longer has this dialog's row.
      setOpen(false)
      await queryClient.invalidateQueries({ queryKey: bookQuery(String(bookId)).queryKey })
      onRemoved()
    },
  })

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        mutation.reset()
      }}
    >
      <AlertDialogTrigger asChild>
        <OnlineButton size="sm" variant="outline" aria-label={`Delete reading session from ${formatDate(session.date)}`}>
          Delete
        </OnlineButton>
      </AlertDialogTrigger>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          // The button that would get the focus is about to go.
          if (removed.current) event.preventDefault()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this reading session?</AlertDialogTitle>
          <AlertDialogDescription>
            {capitalised(positionText(session))} on {formatDate(session.date)}.
          </AlertDialogDescription>
          {mutation.isError && (
            <p role="alert" className="problem">
              {statusOf(mutation.error) === 401
                ? 'Your session has ended. Log in again to delete the session.'
                : 'Deleting the session failed. Try again.'}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep session</AlertDialogCancel>
          <Button busy={mutation.isPending} onClick={() => mutation.mutate()}>
            Delete session
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
