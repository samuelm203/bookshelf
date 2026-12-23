import { createContext, useContext, useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError, startTimer, type Outcome, type Timer } from '@/lib/api'
import { today } from '@/lib/format'
import { goalsQuery, shelfQuery, statisticsQuery, timerQuery } from '@/lib/queries'

/** Why the Owner stops the Timer, and what follows. */
export type StopRequest = {
  /** What the Owner is about to do with the Read. */
  outcome?: Outcome
  /** Title of the Book for which the next Timer is waiting. */
  next?: string
  /** Called once the time was saved, together with the outcome. */
  onSaved?: () => void
  /** Called once the time was thrown away. The outcome is then still to be done. */
  onDiscarded?: () => void
}

/** Opens the dialog that stops the Timer. */
export const StopTimerContext = createContext<(request: StopRequest) => void>(() => {})

export const useStopTimer = () => useContext(StopTimerContext)

/** Refreshes everything that a Timer changes when it starts or stops. */
export function useRefreshTimer() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all(
      [timerQuery.queryKey, goalsQuery.queryKey, shelfQuery.queryKey, statisticsQuery.queryKey, ['book']].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    )
}

export function useStartTimer(bookId: number) {
  const refresh = useRefreshTimer()
  return useMutation({
    mutationFn: () => startTimer(bookId, today()),
    onSuccess: refresh,
    // One may have been started elsewhere in the meantime.
    onError: (error) => {
      if (error instanceof ApiError) void refresh()
    },
  })
}

/** Seconds since the Timer was started, given when this device learned of it. */
export const elapsedSeconds = (timer: Timer, learnedAt: number) =>
  timer.elapsedSeconds + Math.max(0, Math.floor((Date.now() - learnedAt) / 1000))

/** Draws the component anew every second. */
export function useEverySecond() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const interval = setInterval(() => setTick((tick) => tick + 1), 1000)
    return () => clearInterval(interval)
  }, [])
}
