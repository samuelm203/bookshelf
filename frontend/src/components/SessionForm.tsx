import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Field, MinutesField, ReachedField, type Unit } from '@/components/SessionFields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError, type ReadingSessionDetails } from '@/lib/api'
import { today } from '@/lib/format'
import { bookQuery } from '@/lib/queries'

const statusOf = (error: Error) => (error instanceof ApiError ? error.status : null)

/** Saves a change to the sessions and refreshes them before calling [onDone]. */
function useSessionMutation<T>(bookId: number, save: (input: T) => Promise<void>, onDone: () => void) {
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: bookQuery(String(bookId)).queryKey })
  return useMutation({
    mutationFn: save,
    onSuccess: async () => {
      await refresh()
      onDone()
    },
    // The server may have refused because the Read or its sessions were changed elsewhere in the meantime.
    onError: (error) => {
      const status = statusOf(error)
      if (status === 404 || status === 409) void refresh()
    },
  })
}

type SessionFormProps = {
  bookId: number
  /** The dates of the Read, as far as they are known. */
  read: { startedOn?: string | null; finishedOn?: string | null }
  /** What is to be changed, or null for a new session. */
  session: ReadingSessionDetails | null
  unit: Unit
  save: (details: ReadingSessionDetails) => Promise<void>
  close: () => void
}

export function SessionForm({ bookId, read, session, unit, save, close }: SessionFormProps) {
  const [entries, setEntries] = useState(() => ({
    date: session?.date ?? today(),
    unit: session ? (session.page !== null ? ('page' as const) : ('percentage' as const)) : unit,
    reached: String(session?.page ?? session?.percentage ?? ''),
    minutes: String(session?.minutes ?? ''),
  }))
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  const mutation = useSessionMutation(bookId, save, close)
  const errors = mutation.error instanceof ApiError ? mutation.error.fieldErrors : {}
  const reachedError = errors.page ?? errors.percentage

  useEffect(() => {
    if (mutation.error) form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
  }, [mutation.error])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (mutation.isPending) return
    const reached = entries.reached === '' ? null : Number(entries.reached)
    mutation.mutate({
      date: entries.date,
      page: entries.unit === 'page' ? reached : null,
      percentage: entries.unit === 'percentage' ? reached : null,
      minutes: entries.minutes === '' ? null : Number(entries.minutes),
    })
  }

  function change(changes: Partial<typeof entries>) {
    setEntries({ ...entries, ...changes })
    // An earlier error may not apply to the new entries.
    if (!mutation.isPending) mutation.reset()
  }

  const described = (field: string, error: string | undefined) => ({
    id: `${id}-${field}`,
    'aria-invalid': !!error,
    'aria-describedby': error ? `${id}-${field}-error` : undefined,
  })

  return (
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      aria-label={session ? 'Edit reading session' : 'Log reading'}
      className="surface-pale grid max-w-md gap-4 p-5"
    >
      <Field id={`${id}-date`} label="Date" error={errors.date}>
        <Input
          type="date"
          required
          autoFocus
          min={read.startedOn ?? undefined}
          max={read.finishedOn ?? today()}
          value={entries.date}
          readOnly={mutation.isPending}
          onChange={(event) => change({ date: event.target.value })}
          {...described('date', errors.date)}
        />
      </Field>
      <ReachedField id={id} value={entries} error={reachedError} disabled={mutation.isPending} onChange={change} />
      <MinutesField
        id={id}
        value={entries.minutes}
        error={errors.minutes}
        disabled={mutation.isPending}
        onChange={(minutes) => change({ minutes })}
      />
      {mutation.isError && (
        <p role="alert" className="problem">
          {saveError(mutation.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={mutation.isPending}>
          {session ? 'Save changes' : 'Save session'}
        </Button>
        <Button type="button" variant="outline" busy={mutation.isPending} onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function saveError(error: Error): string {
  const status = statusOf(error)
  if (status === 400) return 'Some details need another look.'
  if (status === 401) return 'Your session has ended. Log in again in another tab, then save.'
  if (status === 404) return 'This is no longer on the shelf.'
  if (status === 409) return 'This read is finished, so no session can be added to it.'
  return 'Saving failed. Check your connection and try again.'
}
