export const formatYear = (year: number) => (year < 0 ? `${-year} BC` : String(year))

// An ISO date without a time is read as UTC, so it must be shown as UTC too.
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' })

/** Writes out an ISO date, such as 5 January 2026. Of a day that is unknown, there is only the year. */
export const formatDate = (date: string) => (date.length === 4 ? date : dateFormat.format(new Date(date)))

/** Today where the browser is, as an ISO date. */
export function today(): string {
  const now = new Date()
  const twoDigits = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`
}

/** Writes out a duration, such as 45 min or 2 h 5 min. */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours && `${hours}\u00a0h`, (rest || !hours) && `${rest}\u00a0min`].filter(Boolean).join('\u00a0')
}

/** Writes out an estimated duration, such as 45 min or 5 h, without pretending to be exact. */
export function formatRoughly(minutes: number): string {
  if (minutes < 60) return `${Math.max(5, Math.round(minutes / 5) * 5)} min`
  const hours = Math.round(minutes / 30) / 2
  return `${hours} h`
}

/** Writes out a running time, such as 5:09 or 1:05:09. */
export function formatClock(seconds: number): string {
  const twoDigits = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return `${hours ? `${hours}:${twoDigits(minutes)}` : minutes}:${twoDigits(seconds % 60)}`
}
