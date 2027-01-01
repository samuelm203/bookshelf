import { useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { cn } from 'cn'
import { Link, NavLink } from 'react-router'
import { BackToProjects } from '@/components/BackToProjects'
import { NameWord } from '@/components/NameWord'
import { OwnerName } from '@/components/OwnerName'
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
import { shelfQuery, shelfQuotesQuery, useIsOwner } from '@/lib/queries'
import { discardAllWaiting, useWaiting } from '@/lib/waiting'

/** Frame around the pages: blocks of colour without gaps, and the footer. The shelf has the name at its side. */
export function Page({ isHome = false, aside, children }: { isHome?: boolean; aside?: ReactNode; children: ReactNode }) {
  return (
    <div data-page className="flex min-h-svh flex-col">
      {isHome ? <Home aside={aside}>{children}</Home> : <Subpage>{children}</Subpage>}
    </div>
  )
}

function Home({ aside, children }: { aside: ReactNode; children: ReactNode }) {
  const isOwner = useIsOwner()
  const heading = useHeading()
  return (
    <div className="grid flex-1 grid-cols-1 grid-rows-[auto_1fr_auto] min-[900px]:grid-cols-[19vw_minmax(0,1fr)] min-[900px]:grid-rows-[1fr_auto]">
      {/* Its blocks are in the same grid as the footer, so the name goes down to the end of the page. */}
      <main className="contents">
        <div data-block className="surface-deep min-[900px]:row-span-2">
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
            <div data-block className="surface-soft block-space flex flex-col justify-between gap-6">
              <div className="grid gap-1">
                <p className="lead-text text-balance">
                  The books on <OwnerName />'s shelf, in alphabetical order.
                </p>
                <OfflineNote />
              </div>
              {isOwner && <Navigation />}
            </div>
            <ReadingNow />
            {aside}
          </div>
          {children}
        </div>
      </main>
      <HomeFooter />
    </div>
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
      <Footer />
    </>
  )
}

/** Beside the name: the schemes, and the way back for whoever came from samuelming.ch. */
function HomeFooter() {
  const isOwner = useIsOwner()
  return (
    <footer className="grid grid-cols-1 md:auto-cols-fr md:grid-flow-col md:grid-cols-none">
      {/* Beside the way back the schemes stand in two rows, to fill the height of its word. */}
      <div
        data-block
        className="surface-soft flex flex-wrap items-end justify-between gap-x-8 gap-y-1 px-[max(1.1rem,2.6vw)] py-[max(1.1rem,1.6vw)] md:[&:not(:last-child)>[role=group]]:grid md:[&:not(:last-child)>[role=group]]:grid-cols-[auto_auto] md:[&:not(:last-child)>[role=group]]:content-between md:[&:not(:last-child)>[role=group]]:self-stretch"
      >
        <SchemePicker className="lead-text" />
        <div className="flex flex-wrap items-center gap-x-6">
          {isOwner && <LogoutButton />}
        </div>
      </div>
      <BackToProjects asBlock />
    </footer>
  )
}

function Footer() {
  const isOwner = useIsOwner()
  return (
    <footer
      data-block
      className="surface-deep flex flex-wrap items-center justify-between gap-x-8 gap-y-1 px-[max(1.1rem,2.6vw)] py-4"
    >
      <SchemePicker className="link-text" />
      <div className="flex flex-wrap items-center gap-x-6">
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

/** The Books being read, if there are any. */
function ReadingNow() {
  const shelf = useQuery(shelfQuery).data
  const quotes = useQuery(shelfQuotesQuery)
  const books = shelf?.books.filter(({ id }) => shelf.reading.includes(id)) ?? []
  // Comes together with the Books, which wait for the Quotes. Alone it would push them down.
  if (books.length === 0 || quotes.isPending) return null
  return (
    <section data-block className="surface-vivid block-space @container flex min-w-0 flex-col justify-between gap-6">
      <h2 className="text-[0.9375rem] font-[380] tracking-normal [font-stretch:87%]">Reading now</h2>
      <ul className="grid gap-4">
        {books.map((book) => (
          <li key={book.id}>
            <p
              className={cn(
                'strong-text leading-none wrap-anywhere',
                books.length === 1 ? 'text-[clamp(1.75rem,11cqi,4rem)]' : 'text-[clamp(1.25rem,7cqi,2.25rem)]',
              )}
            >
              {/* Only the Owner is told the status, and only the Owner can open a Book. */}
              {book.status ? (
                <Link to={`/books/${book.id}`} className="hover:underline">
                  {book.title}
                </Link>
              ) : (
                book.title
              )}
            </p>
            {book.authors.length > 0 && <p className="mt-1.5 wrap-anywhere">{book.authors.join(', ')}</p>}
          </li>
        ))}
      </ul>
    </section>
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

/** Keeps the room of what is still loading, so the footer does not jump down once it is there. */
export const Loading = () => <div data-block aria-hidden className="surface-pale min-h-svh" />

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
