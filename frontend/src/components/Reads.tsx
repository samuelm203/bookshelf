import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  ApiError,
  correctRead,
  deleteRead,
  finishRead,
  pauseRead,
  resumeRead,
  startRead,
  type Read,
  type ReadDates,
} from '@/lib/api'
import { formatDate, today } from '@/lib/format'
import { bookQuery, readsQuery, shelfQuery, useIsOwner } from '@/lib/queries'

/** What the Owner is asked about in the dialog. */
type Task = DatesTask | { kind: 'delete'; read: Read }
type DatesTask = { kind: 'start' } | { kind: 'finish' | 'correct'; read: Read }

/** All Reads of a Book, which the Owner can also change here. */
export function Reads({ bookId }: { bookId: number }) {
  const isOwner = useIsOwner()
  const reads = useQuery(readsQuery(String(bookId)))
  const [task, setTask] = useState<Task | null>(null)
  const [open, setOpen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  async function ask(next: Task) {
    opener.current = document.activeElement as HTMLElement | null
    if (next.kind === 'correct') {
      // The dates on the page may have been corrected elsewhere, so the form starts from the current ones.
      const { id } = next.read
      const { data } = await reads.refetch()
      const current = data?.reads.find((read) => read.id === id)
      if (!current) return
      next = { ...next, read: current }
    }
    setTask(next)
    setOpen(true)
  }

  if (!reads.data) {
    return (
      reads.isError && (
        <div role="alert" className="mt-10 grid justify-items-start gap-3 border-t pt-6">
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
    <section aria-labelledby="reads" className="mt-10 border-t pt-6">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h2 id="reads" ref={heading} tabIndex={-1} className="font-heading text-2xl outline-none">
          Reads
        </h2>
        {isOwner && list.every((read) => read.status === 'finished') && (
          <Button onClick={() => ask({ kind: 'start' })}>{list.length > 0 ? 'Read again' : 'Start reading'}</Button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-muted-foreground mt-2">Not started yet.</p>
      ) : (
        <ul className="mt-2 divide-y">
          {list.map((read) => (
            <li key={read.id} className="py-4">
              <StatusLabel status={read.status} />
              <Dates read={read} />
              {isOwner && <Controls bookId={bookId} read={read} ask={ask} />}
            </li>
          ))}
        </ul>
      )}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The button that opened the dialog may be gone, for example after deleting the Read.
            const target = opener.current?.isConnected ? opener.current : heading.current
            target?.focus()
          }}
        >
          {task?.kind === 'delete' && <DeleteRead bookId={bookId} read={task.read} close={() => setOpen(false)} />}
          {task && task.kind !== 'delete' && <DatesForm bookId={bookId} task={task} close={() => setOpen(false)} />}
        </AlertDialogContent>
      </AlertDialog>
    </section>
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

function Controls({ bookId, read, ask }: { bookId: number; read: Read; ask: (task: Task) => void }) {
  const paused = read.status === 'paused'
  const toggle = useReadMutation(bookId, () => (paused ? resumeRead(read.id) : pauseRead(read.id)))

  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        {read.status !== 'finished' && (
          <>
            <Button size="sm" onClick={() => ask({ kind: 'finish', read })}>
              Finish
            </Button>
            {/* Not disabled while saving, because that would take the keyboard focus away. */}
            <Button size="sm" variant="outline" onClick={() => !toggle.isPending && toggle.mutate()}>
              {paused ? 'Resume' : 'Pause'}
            </Button>
          </>
        )}
        <Button size="sm" variant="outline" onClick={() => ask({ kind: 'correct', read })}>
          Edit dates
        </Button>
        <Button size="sm" variant="destructive" onClick={() => ask({ kind: 'delete', read })}>
          Delete
        </Button>
      </div>
      {toggle.isError && <ErrorMessage error={toggle.error} className="mt-2" />}
    </>
  )
}

const titles = { start: 'Start reading', finish: 'Finish this read', correct: 'Edit dates' }
const descriptions = {
  start: 'When did you start this book?',
  finish: 'When did you finish this book?',
  correct: 'Correct when you read this book.',
}

function DatesForm({ bookId, task, close }: { bookId: number; task: DatesTask; close: () => void }) {
  const read = task.kind === 'start' ? null : task.read
  const [dates, setDates] = useState<ReadDates>(() => ({
    startedOn: read ? read.startedOn : today(),
    finishedOn: task.kind === 'finish' ? today() : (read?.finishedOn ?? null),
  }))
  const mutation = useReadMutation(
    bookId,
    () => {
      if (task.kind === 'start') return startRead(bookId, dates.startedOn ?? '')
      if (task.kind === 'finish') return finishRead(task.read.id, dates.finishedOn ?? '')
      return correctRead(task.read.id, dates)
    },
    close,
  )
  const errors = mutation.error instanceof ApiError ? mutation.error.fieldErrors : {}
  const showsStart = task.kind !== 'finish'
  // The error covers a Read that was finished elsewhere after the form was opened.
  const showsFinish = dates.finishedOn !== null || !!errors.finishedOn

  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate()
  }

  function change(changes: Partial<ReadDates>) {
    setDates({ ...dates, ...changes })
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
          label="Started on"
          value={dates.startedOn}
          error={errors.startedOn}
          onChange={(startedOn) => change({ startedOn })}
        />
      )}
      {showsFinish && (
        <DateField
          id="finishedOn"
          label="Finished on"
          value={dates.finishedOn}
          error={errors.finishedOn}
          onChange={(finishedOn) => change({ finishedOn })}
        />
      )}
      {mutation.isError && Object.keys(errors).length === 0 && <ErrorMessage error={mutation.error} />}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button type="submit" disabled={mutation.isPending}>
          {task.kind === 'start' ? 'Start' : task.kind === 'finish' ? 'Finish' : 'Save dates'}
        </Button>
      </AlertDialogFooter>
    </form>
  )
}

type DateFieldProps = { id: string; label: string; value: string | null; error?: string; onChange: (value: string) => void }

function DateField({ id, label, value, error, onChange }: DateFieldProps) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="date"
        required
        max={today()}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  )
}

function DeleteRead({ bookId, read, close }: { bookId: number; read: Read; close: () => void }) {
  const mutation = useReadMutation(bookId, () => deleteRead(read.id), close)

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete this read?</AlertDialogTitle>
        <AlertDialogDescription>
          {read.startedOn ? `The read you started on ${formatDate(read.startedOn)}` : 'This read'} is deleted for good. The
          book stays on the shelf.
        </AlertDialogDescription>
        {mutation.isError && <ErrorMessage error={mutation.error} />}
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Keep read</AlertDialogCancel>
        <Button variant="destructive" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          Delete read
        </Button>
      </AlertDialogFooter>
    </>
  )
}

/** Saves a change to a Read and refreshes everything that shows it before calling [onDone]. */
function useReadMutation(bookId: number, save: () => Promise<void>, onDone?: () => void) {
  const queryClient = useQueryClient()
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: bookQuery(String(bookId)).queryKey }),
      queryClient.invalidateQueries({ queryKey: shelfQuery.queryKey }),
    ])
  return useMutation({
    mutationFn: save,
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
    <p role="alert" className={`text-destructive text-sm ${className}`}>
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
