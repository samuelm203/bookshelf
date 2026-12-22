import type { ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { ApiError, logout } from '@/lib/api'
import { useIsOwner } from '@/lib/queries'

/** Frame around every page. The site name is the page's heading unless the page brings its own. */
export function Page({ isHome = false, actions, children }: { isHome?: boolean; actions?: ReactNode; children: ReactNode }) {
  const isOwner = useIsOwner()
  const name = <Link to="/">Bookshelf</Link>
  return (
    <div className="mx-auto flex min-h-svh max-w-5xl flex-col px-6 sm:px-10">
      <header className="flex min-h-24 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
        {isHome ? <h1 className="font-heading text-3xl">{name}</h1> : <p className="font-heading text-3xl">{name}</p>}
        {isOwner && (
          <div className="flex items-center gap-2">
            {actions}
            <Button asChild variant="ghost">
              <Link to="/statistics">Statistics</Link>
            </Button>
            <LogoutButton />
          </div>
        )}
      </header>
      <main className="flex flex-1 flex-col pb-24">{children}</main>
    </div>
  )
}

/** Centered message in place of the content, such as an error. */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="alert" className="m-auto grid justify-items-center gap-4 text-center">
      <p className="font-heading text-2xl">{title}</p>
      {children}
    </div>
  )
}

function LogoutButton() {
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
    <>
      {mutation.isError && (
        <p role="alert" className="text-destructive text-sm">
          Logging out failed.
        </p>
      )}
      <Button variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
        Log out
      </Button>
    </>
  )
}
