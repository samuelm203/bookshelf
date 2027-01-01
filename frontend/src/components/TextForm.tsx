import { useEffect, useId, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ApiError, type BookTextDetails, type BookTextKind } from '@/lib/api'
import { today } from '@/lib/format'
import { refreshTexts } from '@/lib/queries'

/** Counts the forms that are open in a section. */
export type SetOpenForms = Dispatch<SetStateAction<number>>

type TextFormProps = {
  kind: BookTextKind
  bookId: number
  /** What is to be changed, or null for a new text. */
  text: BookTextDetails | null
  save: (details: BookTextDetails) => Promise<void>
  setOpenForms?: SetOpenForms
  close: () => void
}

export function TextForm({ kind, bookId, text, save, setOpenForms, close }: TextFormProps) {
  const one = kind === 'quotes' ? 'quote' : 'note'
  const [entries, setEntries] = useState(() => ({
    text: text?.text ?? '',
    date: text?.date ?? today(),
    page: text?.page?.toString() ?? '',
  }))
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: async () => {
      await refreshTexts(queryClient, kind, bookId)
      close()
    },
  })
  const fieldErrors = mutation.error instanceof ApiError ? mutation.error.fieldErrors : {}

  useEffect(() => {
    setOpenForms?.((count) => count + 1)
    return () => setOpenForms?.((count) => count - 1)
  }, [setOpenForms])

  useEffect(() => {
    if (mutation.error) form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
  }, [mutation.error])

  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate({ ...entries, page: entries.page ? Number(entries.page) : null })
  }

  const field = (name: keyof typeof entries) => ({
    id: `${id}-${name}`,
    value: entries[name],
    // What is typed while saving would be lost when the form closes.
    readOnly: mutation.isPending,
    'aria-invalid': !!fieldErrors[name],
    'aria-describedby': fieldErrors[name] ? `${id}-${name}-error` : undefined,
    onChange: (event: { target: { value: string } }) => {
      setEntries({ ...entries, [name]: event.target.value })
      // An earlier error may not apply to the new entries.
      if (!mutation.isPending) mutation.reset()
    },
  })

  return (
    <form
      ref={form}
      onSubmit={submit}
      aria-label={text ? `Edit ${one}` : `Add ${one}`}
      className="surface-pale mt-4 grid gap-4 p-5 [text-shadow:none]"
    >
      <Field id={`${id}-text`} label={kind === 'quotes' ? 'Quote' : 'Note'} error={fieldErrors.text}>
        <Textarea required autoFocus className="max-h-[60svh] min-h-28" {...field('text')} />
      </Field>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field id={`${id}-date`} label="Date" error={fieldErrors.date}>
          <Input type="date" required {...field('date')} />
        </Field>
        <Field id={`${id}-page`} label="Page (optional)" error={fieldErrors.page}>
          {/* The largest number the API can read. */}
          <Input type="number" min={1} max={2147483647} step={1} {...field('page')} />
        </Field>
      </div>
      {mutation.isError && (
        <p role="alert" className="problem">
          {saveErrorMessage(mutation.error, one, text !== null)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={mutation.isPending}>
          {text ? 'Save changes' : `Save ${one}`}
        </Button>
        <Button type="button" variant="outline" busy={mutation.isPending} onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="problem">
          {error}
        </p>
      )}
    </div>
  )
}

function saveErrorMessage(error: Error, one: string, isEdit: boolean): string {
  const status = error instanceof ApiError ? error.status : null
  if (status === 400) return 'Some details need another look.'
  if (status === 401) return 'Your session has ended. Log in again in another tab, then save.'
  if (status === 404) return isEdit ? `This ${one} no longer exists.` : 'This book is no longer on the shelf.'
  return 'Saving failed. Check your connection and try again.'
}
