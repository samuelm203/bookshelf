import { Fragment, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, NavLink } from 'react-router'
import { Pond } from '@/components/Pond'
import { SchemePicker } from '@/components/SchemePicker'
import { ApiError, logout } from '@/lib/api'
import { useIsOffline } from '@/lib/connection'
import { shelfQuery, useIsOwner } from '@/lib/queries'

/** Frame around every page: a pond with the content on it, and the footer. */
export function Page({ isHome = false, children }: { isHome?: boolean; children: ReactNode }) {
  const isOwner = useIsOwner()
  return (
    <div className="flex min-h-svh flex-col">
      <Pond>
        {isHome ? (
          <>
            <h1
              data-pond="calm"
              className="text-vivid w-max max-w-full pb-[0.12em] text-[clamp(4.5rem,21vw,6rem)] leading-[0.72] sm:text-[clamp(6rem,15vw,14.5rem)]"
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
            {isOwner ? <Navigation /> : <NavigationLink to="/">bookshelf</NavigationLink>}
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

/** Says why everything that needs the server is locked. */
function OfflineNote() {
  return <p role="status">{useIsOffline() && 'Offline. This is what was last loaded.'}</p>
}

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
export function PageHeading({ children }: { children: ReactNode }) {
  return (
    <h1
      data-pond="calm"
      className="on-water mt-6 w-max max-w-full pb-[0.12em] text-[clamp(3rem,15vw,4.5rem)] leading-[0.84] text-balance sm:text-[clamp(4.5rem,8.4vw,8rem)]"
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
    onSuccess: () => queryClient.resetQueries(),
  })

  return (
    <div className="flex flex-wrap items-center gap-x-4">
      {mutation.isError && (
        <p role="alert" className="problem">
          Logging out failed.
        </p>
      )}
      <button
        type="button"
        disabled={mutation.isPending || isOffline}
        onClick={() => mutation.mutate()}
        className="pixel-text min-h-11 disabled:opacity-60 decoration-3 underline-offset-4 hover:underline"
      >
        Log out
      </button>
    </div>
  )
}
