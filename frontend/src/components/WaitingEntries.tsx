import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { SessionForm } from '@/components/SessionForm'
import { TextForm, type SetOpenForms } from '@/components/TextForm'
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
import { cn } from '@/lib/utils'
import { changeWaiting, describe, discardWaiting, hold, type WaitingEntry } from '@/lib/waiting'

const names = { session: 'Reading session', notes: 'Note', quotes: 'Quote' }

type Props = {
  entries: WaitingEntry[]
  /** When the session has ended, only open forms are left, so nothing typed is lost and nothing else is shown. */
  isOwner: boolean
  /** Whether to name the Book of each. */
  withBook?: boolean
  setOpenForms?: SetOpenForms
  className?: string
}

/** What was recorded without a connection and is not saved yet. */
export function WaitingEntries({ entries, isOwner, withBook = false, setOpenForms, className }: Props) {
  if (entries.length === 0) return null
  return (
    <ul className={cn('grid gap-8', className)}>
      {entries.map((one) => (
        <Item key={one.key} one={one} isOwner={isOwner} withBook={withBook} setOpenForms={setOpenForms} />
      ))}
    </ul>
  )
}

type ItemProps = Pick<Props, 'isOwner' | 'setOpenForms'> & { one: WaitingEntry; withBook: boolean }

function Item({ one, isOwner, withBook, setOpenForms }: ItemProps) {
  // Once the form was closed, the focus goes back to the button that opened it.
  const [form, setForm] = useState<'initial' | 'open' | 'closed'>('initial')
  const { entry, title, problem, isUnsure } = one
  if (form === 'open') {
    return (
      <li>
        <ChangeForm one={one} setOpenForms={setOpenForms} close={() => setForm('closed')} />
      </li>
    )
  }
  if (!isOwner) return null

  const { text, origin } = describe(entry)
  const name = `${names[entry.kind].toLowerCase()} from ${origin}`
  return (
    <li>
      {withBook && (
        <p className="mb-2 wrap-anywhere">
          {names[entry.kind]} ·{' '}
          <Link to={`/books/${entry.bookId}`} className="underline decoration-2 underline-offset-4 hover:decoration-4">
            {title}
          </Link>
        </p>
      )}
      <p
        className={cn(
          'text-[1.0625rem] wrap-anywhere whitespace-pre-wrap',
          entry.kind === 'quotes' && "before:content-['“'] after:content-['”']",
        )}
      >
        {text}
      </p>
      <p className="mt-2 text-sm">
        {origin}
        {problem === null && (isUnsure ? ' · Waiting for an answer' : ' · Waiting')}
      </p>
      {problem !== null && <p className="problem mt-2 w-fit">Not saved. {problem}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {/* The server may have it already, and would not take another version of it. */}
        <Button
          size="sm"
          variant="outline"
          autoFocus={form === 'closed'}
          disabled={isUnsure}
          aria-label={`Edit ${name}`}
          onClick={() => setForm('open')}
        >
          Edit
        </Button>
        <CopyButton text={entry.kind === 'session' ? `${title}, ${origin}: ${text}` : text} name={name} />
        <DiscardButton one={one} text={text} name={name} />
      </div>
    </li>
  )
}

function ChangeForm({ one, setOpenForms, close }: { one: WaitingEntry; setOpenForms?: SetOpenForms; close: () => void }) {
  const { key, entry, limits } = one
  // It must not be sent while it is being changed.
  useEffect(() => hold(key), [key])
  if (entry.kind === 'session') {
    return (
      <SessionForm
        bookId={entry.bookId}
        read={{ startedOn: limits.startedOn }}
        session={entry.details}
        unit="page"
        save={(details) => changeWaiting(one, { ...entry, details })}
        close={close}
      />
    )
  }
  return (
    <TextForm
      kind={entry.kind}
      bookId={entry.bookId}
      text={entry.details}
      save={(details) => changeWaiting(one, { ...entry, details })}
      setOpenForms={setOpenForms}
      close={close}
    />
  )
}

function CopyButton({ text, name }: { text: string; name: string }) {
  const [outcome, setOutcome] = useState<'copied' | 'failed' | null>(null)
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setOutcome('copied'),
      () => setOutcome('failed'),
    )
  return (
    <Button size="sm" variant="outline" aria-label={outcome === null ? `Copy ${name}` : undefined} onClick={copy}>
      {outcome === 'copied' ? 'Copied' : outcome === 'failed' ? 'Copying failed' : 'Copy'}
    </Button>
  )
}

function DiscardButton({ one: { key, isUnsure }, text, name }: { one: WaitingEntry; text: string; name: string }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" aria-label={`Discard ${name}`}>
          Discard
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard this entry?</AlertDialogTitle>
          <AlertDialogDescription className="line-clamp-3 wrap-anywhere">“{text}”</AlertDialogDescription>
          {isUnsure && <p>It was sent without an answer, so it may already be saved.</p>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <Button onClick={() => discardWaiting(key)}>Discard</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
