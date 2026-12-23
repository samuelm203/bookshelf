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
