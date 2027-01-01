import { Fragment, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, NavLink } from 'react-router'
import { BackToProjects } from '@/components/BackToProjects'
import { Pond } from '@/components/Pond'
import { SchemePicker } from '@/components/SchemePicker'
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
import { ApiError, logout } from '@/lib/api'
import { useIsOffline } from '@/lib/connection'
import { discardEntries, useEntries } from '@/lib/entries'
import { focusHeading, useHeading } from '@/lib/heading'
import { announceLogout } from '@/lib/logout'
import { shelfQuery, useIsOwner } from '@/lib/queries'
import { discardAllWaiting, useWaiting } from '@/lib/waiting'

/** Frame around every page: a pond with the content on it, and the footer. */
export function Page({ isHome = false, children }: { isHome?: boolean; children: ReactNode }) {
  const isOwner = useIsOwner()
  const heading = useHeading()
  return (
    <div className="flex min-h-svh flex-col">
      <Pond>
        {isHome ? (
          <>
            {/* The large letters below reach beyond their line, and would take its clicks. */}
            <div data-pond="calm" className="on-water relative z-10 mb-4 w-max max-w-full empty:hidden">
              <BackToProjects />
            </div>
            <h1
              ref={heading}
              tabIndex={-1}
              data-pond="calm"
              className="text-vivid w-max max-w-full pb-[0.12em] text-[clamp(min(4.5rem,23vw),21vw,6rem)] outline-none leading-[0.72] sm:text-[clamp(6rem,15vw,14.5rem)]"
            >
              bookshelf
            </h1>
            <div data-pond="calm" className="on-water mt-6 flex flex-wrap items-center justify-between gap-x-10 gap-y-2">
              <div className="grid gap-1">
                <p>The books on my shelf, in alphabetical order.</p>
                <ReadingNow />
                <OfflineNote />
              </div>
              {isOwner && <Navigation />}
            </div>
          </>
        ) : (
          <div data-pond="calm" className="on-water w-max max-w-full">
            <div className="flex flex-wrap gap-x-10">
              <BackToProjects />
              {isOwner ? <Navigation /> : <NavigationLink to="/">bookshelf</NavigationLink>}
            </div>
            <OfflineNote />
          </div>
        )}
        {children}
      </Pond>
      <footer className="surface-pale flex flex-wrap items-center justify-between gap-x-10 gap-y-2 px-[max(1rem,3vw)] py-6">
        <SchemePicker />
        {isOwner && <LogoutButton />}
      </footer>
    </div>
  )
}

/** Says why what needs the server is locked, and what still has to get there. */
function OfflineNote() {
  const isOffline = useIsOffline()
  const isOwner = useIsOwner()
  const waiting = useWaiting()
  const refused = waiting.filter(({ problem }) => problem !== null).length
  return (
    <div role="status">
      {isOffline && <p>Offline. This is what was last loaded.</p>}
      {waiting.length > 0 && (
        <Link
          to={isOwner ? '/waiting' : '/login'}
          className="flex min-h-11 w-fit items-center underline decoration-2 underline-offset-4 hover:decoration-4"
        >
          {!isOwner
            ? `Log in to send ${entries(waiting.length)}`
            : refused > 0
              ? `${entries(refused)} could not be saved`
              : `${entries(waiting.length)} waiting`}
        </Link>
      )}
    </div>
  )
}

const entries = (count: number) => (count === 1 ? '1 entry' : `${count} entries`)

/** Names the Books being read, if there are any. */
function ReadingNow() {
  const shelf = useQuery(shelfQuery).data
  const books = shelf?.books.filter(({ id }) => shelf.reading.includes(id)) ?? []
  if (books.length === 0) return null
  return (
    <p className="wrap-anywhere">
      Reading now:{' '}
      {books.map((book, index) => (
        <Fragment key={book.id}>
          {index > 0 && ', '}
          {/* Only the Owner is told the status, and only the Owner can open a Book. */}
          {book.status ? (
            <Link to={`/books/${book.id}`} className="underline decoration-2 underline-offset-4 hover:decoration-4">
              {book.title}
            </Link>
          ) : (
            book.title
          )}
        </Fragment>
      ))}
    </p>
  )
}

function Navigation() {
  const isOffline = useIsOffline()
  return (
    <nav aria-label="Site" className="flex flex-wrap gap-x-6">
      <NavigationLink to="/">Shelf</NavigationLink>
      <NavigationLink to="/statistics">Statistics</NavigationLink>
      <NavigationLink to="/notes-and-quotes">Notes & quotes</NavigationLink>
      {!isOffline && <NavigationLink to="/books/new">Add book</NavigationLink>}
    </nav>
  )
}

function NavigationLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      end
      className="pixel-text flex min-h-11 items-center decoration-3 underline-offset-4 hover:underline aria-[current=page]:font-extrabold aria-[current=page]:underline"
    >
      {children}
    </NavLink>
  )
}

/** The heading of every page but the shelf. */
export function PageHeading({ children }: { children: string }) {
  const heading = useHeading(children)
  return (
    <h1
      ref={heading}
      tabIndex={-1}
      data-pond="calm"
      className="on-water mt-6 w-max max-w-full pb-[0.12em] outline-none text-[clamp(min(3rem,24vw),15vw,4.5rem)] leading-[0.84] text-balance sm:text-[clamp(4.5rem,8.4vw,8rem)]"
    >
      {children}
    </h1>
  )
}

/** Message in place of the content, such as an error. */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="alert" data-pond="calm" className="on-water mt-16 grid w-max max-w-full justify-items-start gap-6">
      <p className="font-heading text-5xl leading-[0.9] font-bold">{title}</p>
      {children}
    </div>
  )
}

function LogoutButton() {
  const isOffline = useIsOffline()
  const waiting = useWaiting()
  const entries = useEntries()
  const unsaved = waiting.length + entries.length
  const [isAsking, setIsAsking] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async () => {
      try {
        await logout()
      } catch (error) {
        // The session had already ended, which is what we want.
        if (!(error instanceof ApiError && error.status === 401)) throw error
      }
    },
    // Drop everything loaded as the Owner, so nothing private stays on a shared device.
    onSuccess: async () => {
      setIsAsking(false)
      if (waiting.length > 0) discardAllWaiting()
      discardEntries()
      announceLogout()
      await queryClient.resetQueries()
      focusHeading()
    },
  })

  return (
    <div className="flex flex-wrap items-center gap-x-4">
      {mutation.isError && !isAsking && (
        <p role="alert" className="problem">
          Logging out failed.
        </p>
      )}
      <button
        ref={button}
        type="button"
        disabled={isOffline}
        aria-disabled={mutation.isPending}
        onClick={() => !mutation.isPending && (unsaved > 0 ? setIsAsking(true) : mutation.mutate())}
        className="pixel-text min-h-11 disabled:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-60 decoration-3 underline-offset-4 hover:underline"
      >
        Log out
      </button>
      <AlertDialog open={isAsking} onOpenChange={(next) => !mutation.isPending && setIsAsking(next)}>
        <AlertDialogContent onCloseAutoFocus={() => button.current?.focus()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Log out anyway?</AlertDialogTitle>
            <AlertDialogDescription>
              {[
                waiting.length > 0 && (waiting.length === 1 ? '1 entry' : `${waiting.length} entries`),
                entries.length > 0 && (entries.length === 1 ? '1 book on your list' : `${entries.length} books on your list`),
              ]
                .filter(Boolean)
                .join(' and ')}{' '}
              {unsaved === 1 ? 'has' : 'have'} not been saved yet. Logging out deletes {unsaved === 1 ? 'it' : 'them'} from this device.
            </AlertDialogDescription>
            {mutation.isError && (
              <p role="alert" className="problem">
                Logging out failed.
              </p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel aria-disabled={mutation.isPending}>Stay logged in</AlertDialogCancel>
            <Button disabled={isOffline} busy={mutation.isPending} onClick={() => mutation.mutate()}>
              Log out
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
