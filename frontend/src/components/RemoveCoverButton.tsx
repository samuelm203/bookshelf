import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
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
import { OnlineButton } from '@/components/OnlineButton'
import { ApiError, removeCover } from '@/lib/api'
import { bookQuery, shelfQuery } from '@/lib/queries'

/** Lets the Owner get rid of a cover that belongs to another book. */
export function RemoveCoverButton({ bookId }: { bookId: number }) {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: () => removeCover(bookId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: shelfQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: bookQuery(String(bookId)).queryKey }),
      ])
      setOpen(false)
    },
  })

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        mutation.reset()
      }}
    >
      <AlertDialogTrigger asChild>
        <OnlineButton variant="outline">Remove cover</OnlineButton>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove this cover?</AlertDialogTitle>
          <AlertDialogDescription>
            The image is deleted for good. The book then shows its title as a cover.
          </AlertDialogDescription>
          {mutation.isError && (
            <p role="alert" className="problem">
              {mutation.error instanceof ApiError && mutation.error.status === 401
                ? 'Your session has ended. Log in again to remove the cover.'
                : 'Removing the cover failed. Try again.'}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep cover</AlertDialogCancel>
          <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            Remove cover
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
