import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ProgressBar } from '@/components/ProgressBar'
import { Button } from '@/components/ui/button'
import { OnlineButton } from '@/components/OnlineButton'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, removeGoal, setGoal, type Goal } from '@/lib/api'
import { today } from '@/lib/format'
import { goalsQuery, useGoals } from '@/lib/queries'

/** The goal of the current year above the shelf, if there is one. */
export function ShelfGoal() {
  const goal = useGoals().data?.find(({ ahead }) => ahead !== null)
  if (!goal) return null
  return (
    <Link
      to="/statistics"
      data-pond="calm"
      className="surface-soft group mt-8 block max-w-xl p-4 outline-offset-4 sm:px-5"
      aria-label={`Yearly goal: ${goalText(goal)}`}
    >
      <Progress goal={goal} />
    </Link>
  )
}

function Progress({ goal }: { goal: Goal }) {
  return (
    <>
      <ProgressBar percentage={Math.min(100, (goal.finished / goal.books) * 100)} />
      <p className="mt-2 group-hover:underline">{goalText(goal)}</p>
    </>
  )
}

/** Such as: 12 of 30 books in 2026 · 2 behind. */
function goalText({ year, books, finished, ahead }: Goal): string {
  const count = `${finished} of ${books} ${books === 1 ? 'book' : 'books'} in ${year}`
  if (finished >= books) return `${count} · goal reached`
  if (!ahead) return ahead === null ? count : `${count} · on track`
  return `${count} · ${Math.abs(ahead)} ${ahead < 0 ? 'behind' : 'ahead'}`
}

/** Shows the goal of this year and lets the Owner set, change and remove it. */
export function GoalSection({ className }: { className: string }) {
  const goals = useGoals()
  const [isEditing, setIsEditing] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  if (!goals.data) {
    return (
      goals.isError && (
        <div role="alert" data-pond="calm" className={`on-water grid justify-items-start gap-3 ${className}`}>
          <p>The yearly goal could not be loaded.</p>
          <Button variant="outline" onClick={() => goals.refetch()}>
            Try again
          </Button>
        </div>
      )
    )
  }
  const goal = goals.data.find(({ ahead }) => ahead !== null)
  const year = goal?.year ?? Number(today().slice(0, 4))

  return (
    <section data-pond="calm" className={`surface-soft p-5 sm:p-7 ${className}`}>
      <h2 ref={heading} tabIndex={-1} className="mb-5 text-[clamp(2.5rem,4.4vw,4.25rem)] outline-none">
        Goal for {year}
      </h2>
      {goal && <Progress goal={goal} />}
      {isEditing ? (
        <GoalForm
          year={year}
          goal={goal}
          close={() => {
            setIsEditing(false)
            heading.current?.focus()
          }}
        />
      ) : (
        <>
          {!goal && <p>How many books do you want to finish this year?</p>}
          <OnlineButton className="mt-4" variant={goal ? 'outline' : 'default'} onClick={() => setIsEditing(true)}>
            {goal ? 'Change goal' : 'Set a goal'}
          </OnlineButton>
        </>
      )}
    </section>
  )
}

function GoalForm({ year, goal, close }: { year: number; goal?: Goal; close: () => void }) {
  const [books, setBooks] = useState(String(goal?.books ?? ''))
  const input = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: (change: 'set' | 'remove') =>
      change === 'remove' ? removeGoal(year) : setGoal(year, books === '' ? null : Number(books)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: goalsQuery.queryKey })
      close()
    },
  })
  const error = mutation.error && errorText(mutation.error)

  useEffect(() => {
    if (mutation.error) input.current?.focus()
  }, [mutation.error])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!mutation.isPending) mutation.mutate('set')
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 grid gap-4">
      <div className="grid max-w-60 gap-2">
        <Label htmlFor="goal">Books to finish</Label>
        <Input
          ref={input}
          id="goal"
          type="number"
          inputMode="numeric"
          required
          autoFocus
          min={1}
          max={1000}
          step={1}
          value={books}
          readOnly={mutation.isPending}
          onChange={(event) => {
            setBooks(event.target.value)
            mutation.reset()
          }}
          aria-invalid={!!error}
          aria-describedby={error ? 'goal-error' : undefined}
        />
      </div>
      {error && (
        <p id="goal-error" role="alert" className="problem">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          Save goal
        </Button>
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={close}>
          Cancel
        </Button>
        {goal && (
          <Button type="button" variant="ghost" disabled={mutation.isPending} onClick={() => mutation.mutate('remove')}>
            Remove goal
          </Button>
        )}
      </div>
    </form>
  )
}

function errorText(error: Error): string {
  if (!(error instanceof ApiError)) return 'Saving failed. Check your connection and try again.'
  if (error.status === 401) return 'Your session has ended. Log in again in another tab, then save.'
  return error.fieldErrors.books ?? 'Saving failed. Try again.'
}
