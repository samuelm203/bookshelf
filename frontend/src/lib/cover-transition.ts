import { useLayoutEffect, type MouseEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import { bookQuery } from '@/lib/queries'
import { drawRing } from '@/pond/open-ring'

/** What the Book page keeps in the history when it was opened from the shelf. */
interface FromShelf {
  shelfScroll: number
  bookId: number
}

/** How long to wait for the Book before opening its page, and then for the page, in ms. */
const PATIENCE = 400

const wait = (time: number) => new Promise<void>((resolve) => setTimeout(resolve, time))

let arrive: (() => void) | undefined

/** Whether a page is about to change, so that a second click does not change it again. */
let isChanging = false

/** Has to be called by what holds the covers of a page, so that a transition knows when they are there. */
export function useCoverArrival() {
  useLayoutEffect(() => arrive?.(), [])
}

const coverOf = (bookId: number) => document.querySelector<HTMLElement>(`[data-cover="${bookId}"]`)

const isPlainClick = ({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent) =>
  button === 0 && !metaKey && !ctrlKey && !shiftKey && !altKey

const canMove = () => 'startViewTransition' in document && !matchMedia('(prefers-reduced-motion: reduce)').matches

/** Changes the page while the cover of a Book moves from its old place to the new one. */
async function moveCover(bookId: number, change: () => Promise<void> | void) {
  const old = coverOf(bookId)
  const centre = old?.getBoundingClientRect()
  let moving: HTMLElement | null = null
  if (old) old.style.viewTransitionName = 'cover'
  const transition = document.startViewTransition(async () => {
    const arrived = new Promise<void>((resolve) => (arrive = resolve))
    void change()
    await Promise.race([arrived, wait(PATIENCE)])
    arrive = undefined
    isChanging = false
    if (old) old.style.viewTransitionName = ''
    moving = coverOf(bookId)
    if (moving) moving.style.viewTransitionName = 'cover'
  })
  // Both fail when the browser skips the transition, for example in a hidden tab. The page has changed all the same.
  transition.ready.then(
    () => centre && drawRing({ x: centre.x + centre.width / 2, y: centre.y + centre.height / 2 }),
    () => {},
  )
  await transition.finished.catch(() => {})
  if (moving) (moving as HTMLElement).style.viewTransitionName = ''
}

/** Opens a Book from the shelf. For the click on its link. */
export function useOpenBook() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  return async (event: MouseEvent, bookId: number) => {
    if (!isPlainClick(event)) return
    event.preventDefault()
    const open = () => {
      const state: FromShelf = { shelfScroll: scrollY, bookId }
      return navigate(`/books/${bookId}`, { state })
    }
    if (!canMove()) return open()
    if (isChanging) return
    isChanging = true
    // The page holds still during a transition, so load what it needs before.
    await Promise.race([queryClient.prefetchQuery(bookQuery(String(bookId))), wait(PATIENCE)])
    await moveCover(bookId, open)
  }
}

/** Goes back to where the Book was opened on the shelf. For the click on the link to the shelf; does nothing on other pages. */
export function useBackToShelf() {
  const navigate = useNavigate()
  const state = useLocation().state as Partial<FromShelf> | null
  return async (event: MouseEvent) => {
    if (!isPlainClick(event) || state?.shelfScroll === undefined || state.bookId === undefined) return
    event.preventDefault()
    const { shelfScroll, bookId } = state
    if (!canMove()) return navigate(-1)
    if (isChanging) return
    isChanging = true
    await moveCover(bookId, () => {
      const settled = arrive
      arrive = () => {
        scrollTo(0, shelfScroll)
        settled?.()
      }
      return navigate(-1)
    })
  }
}
