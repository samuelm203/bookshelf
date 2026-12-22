import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, getSession, login } from '@/lib/api'

export function LoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useQuery({ queryKey: ['session'], queryFn: getSession })
  const [password, setPassword] = useState('')
  const mutation = useMutation({
    mutationFn: login,
    onSuccess: async () => {
      await queryClient.invalidateQueries()
      await navigate('/', { replace: true })
    },
  })

  if (session.data?.owner) return <Navigate to="/" replace />

  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate(password)
  }

  return (
    <main className="mx-auto flex min-h-svh max-w-sm flex-col justify-center px-6 pb-24">
      <h1 className="font-heading text-3xl">
        <Link to="/">Bookshelf</Link>
      </h1>
      <form onSubmit={submit} className="mt-8 grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={mutation.isError}
            aria-describedby={mutation.isError ? 'login-error' : undefined}
          />
          {mutation.isError && (
            <p id="login-error" role="alert" className="text-destructive text-sm">
              {errorMessage(mutation.error)}
            </p>
          )}
        </div>
        <Button type="submit" disabled={mutation.isPending}>
          Log in
        </Button>
      </form>
    </main>
  )
}

function errorMessage(error: Error): string {
  if (error instanceof ApiError && error.status === 401) return 'This password is not correct.'
  if (error instanceof ApiError && error.status === 429) {
    const minutes = Math.ceil((error.retryAfter ?? 900) / 60)
    return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
  }
  return 'Logging in failed. Check your connection and try again.'
}
