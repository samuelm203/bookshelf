import { Fragment, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, NavLink } from 'react-router'
import { BackToProjects } from '@/components/BackToProjects'
import { NameWord } from '@/components/NameWord'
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

/** Frame around the pages: blocks of colour without gaps, and the footer. The shelf has the name at its side. */
export function Page({ isHome = false, aside, children }: { isHome?: boolean; aside?: ReactNode; children: ReactNode }) {
  return (
    <div data-page className="flex min-h-svh flex-col">
      {isHome ? <Home aside={aside}>{children}</Home> : <Subpage>{children}</Subpage>}
      <Footer isHome={isHome} />
    </div>
  )
}

function Home({ aside, children }: { aside: ReactNode; children: ReactNode }) {
  const isOwner = useIsOwner()
  const heading = useHeading()
  return (
    <main className="grid flex-1 grid-cols-1 grid-rows-[auto_1fr] min-[900px]:grid-cols-[19vw_minmax(0,1fr)] min-[900px]:grid-rows-1">
      <div data-block className="surface-deep">
        <h1
          ref={heading}
          tabIndex={-1}
          className="h-[min(34vw,45svh)] p-[max(1.1rem,2vw)] outline-none min-[900px]:sticky min-[900px]:top-0 min-[900px]:h-[calc(100dvh-var(--timer-height,0rem))]"
        >
          <span className="sr-only">bookshelf</span>
          <NameWord />
        </h1>
      </div>
      <div className="flex min-w-0 flex-col *:last:grow">
        <div className="grid grid-cols-1 md:auto-cols-fr md:grid-flow-col md:grid-cols-none">
          <div data-block className="surface-soft block-space flex flex-col justify-between gap-6 min-[900px]:min-h-[15vw]">
            <div className="grid gap-1">
              <p className="lead-text text-balance">The books on my shelf, in alphabetical order.</p>
              <ReadingNow />
              <OfflineNote />
            </div>
            {isOwner && <Navigation />}
          </div>
          {aside}
        </div>
        {children}
      </div>
    </main>
  )
}

function Subpage({ children }: { children: ReactNode }) {
  const isOwner = useIsOwner()
  return (
    <>
      <header data-block className="surface-pale px-[max(1.1rem,2.6vw)] py-1.5">
        <div className="flex flex-wrap gap-x-8">
          <BackToProjects />
          {isOwner ? <Navigation /> : <NavigationLink to="/">bookshelf</NavigationLink>}
        </div>
        <OfflineNote />
      </header>
      <main className="flex flex-1 flex-col *:last:grow">{children}</main>
    </>
  )
}

function Footer({ isHome }: { isHome: boolean }) {
  const isOwner = useIsOwner()
  return (
    <footer
      data-block
      className="surface-deep flex flex-wrap items-center justify-between gap-x-8 gap-y-1 px-[max(1.1rem,2.6vw)] py-4"
    >
      <SchemePicker />
      <div className="flex flex-wrap items-center gap-x-6">
        {isHome && <BackToProjects />}
        {isOwner && <LogoutButton />}
      </div>
    </footer>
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
    <p className="lead-text wrap-anywhere">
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
    <nav aria-label="Site" className="flex flex-wrap gap-x-5">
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
      className="link-text flex min-h-11 items-center underline-offset-4 hover:underline aria-[current=page]:underline"
    >
      {children}
    </NavLink>
  )
}

/** The block with the heading of a page. */
export function PageHeading({ title, children }: { title: string; children?: ReactNode }) {
  const heading = useHeading(title)
  return (
    <div data-block className="surface-deep block-space">
      <h1 ref={heading} tabIndex={-1} className="big-text text-balance outline-none">
        {title}
      </h1>
      {children}
    </div>
  )
}

/** Message in place of the content, such as an error. */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="alert" data-block className="surface-soft block-space grid content-start justify-items-start gap-6">
      <p className="lead-text">{title}</p>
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
        className="link-text min-h-11 underline-offset-4 disabled:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-60 hover:underline"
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
