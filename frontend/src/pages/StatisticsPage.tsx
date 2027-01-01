import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { GoalSection } from '@/components/Goal'
import { Notice, Page, PageHeading } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { ApiError, type Statistics } from '@/lib/api'
import { sessionQuery, statisticsQuery, useGoals } from '@/lib/queries'

export function StatisticsPage() {
  const session = useQuery(sessionQuery)
  const isOwner = session.data?.owner ?? false
  const statistics = useQuery({ ...statisticsQuery, enabled: isOwner })
  const loggedOut = session.data?.owner === false || (statistics.error instanceof ApiError && statistics.error.status === 401)

  return (
    <Page>
      {loggedOut ? (
        <Notice title="Only the owner sees statistics">
          <Button asChild variant="outline">
            <Link to="/login">Log in</Link>
          </Button>
        </Notice>
      ) : statistics.data ? (
        <Figures statistics={statistics.data} />
      ) : statistics.isError || session.isError ? (
        <Notice title="The statistics could not be loaded">
          <Button variant="outline" onClick={() => (session.isError ? session.refetch() : statistics.refetch())}>
            Try again
          </Button>
        </Notice>
      ) : null}
    </Page>
  )
}

const days = (count: number) => (count === 1 ? '1 day' : `${count} days`)

/** Whole hours are enough for a year, except at its beginning. */
function formatHours(minutes: number): string {
  if (minutes === 0) return '–'
  return minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`
}

function Figures({
  statistics: { years: readYears, currentStreak, longestStreak, pace, pagesPerHour },
}: {
  statistics: Statistics
}) {
  const goals = useGoals().data ?? []
  const goalOf = (year: number) => goals.find((goal) => goal.year === year)
  // A year with a goal stays visible, even if nothing was read in it.
  const years = [
    ...readYears,
    ...goals
      .filter(({ year }) => readYears.every((read) => read.year !== year))
      .map(({ year }) => ({ year, books: 0, pages: 0, minutes: 0 })),
  ].sort((one, other) => other.year - one.year)
  const hasTimes = years.some(({ minutes }) => minutes > 0)
  const most = Math.max(...years.map(({ books }) => books))
  return (
    <>
      <PageHeading>Statistics</PageHeading>
      <dl className="mt-12 flex flex-wrap gap-x-[clamp(2.5rem,8vw,8rem)] gap-y-10">
        <Figure label="Current streak" value={days(currentStreak)} />
        <Figure label="Longest streak" value={days(longestStreak)} />
        <Figure label="Pages per reading day" value={pace === null ? '–' : String(pace)} />
        <Figure label="Pages per hour" value={pagesPerHour === null ? '–' : String(pagesPerHour)} />
      </dl>
      <GoalSection className="mt-14 max-w-4xl" />
      <section data-pond="calm" className="surface-pale mt-7 max-w-4xl p-5 sm:p-7">
        <h2 className="text-[clamp(2.5rem,4.4vw,4.25rem)]">By year</h2>
        {years.length === 0 ? (
          <p className="mt-4">Nothing yet. Finish a book or log some reading.</p>
        ) : (
          // Large text can make it wider than the page.
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left">
              <thead className="text-sm">
                <tr>
                  <th scope="col" className="pr-4 font-normal">
                    Year
                  </th>
                  <th scope="col" colSpan={2} className="font-normal">
                    Books
                  </th>
                  <th scope="col" className="pl-4 text-right font-normal">
                    Pages
                  </th>
                  {hasTimes && (
                    <th scope="col" className="pl-4 text-right font-normal">
                      Time
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="font-heading text-[1.7rem] leading-none tabular-nums">
                {years.map(({ year, books, pages, minutes }) => (
                  <tr key={year}>
                    <th scope="row" className="py-1.5 pr-4 font-semibold">
                      {year}
                    </th>
                    <td className="w-full py-1.5">
                      <div className="bg-vivid h-7" style={{ width: `${(books / Math.max(most, 1)) * 100}%` }} />
                    </td>
                    <td className="py-1.5 pl-3 font-semibold whitespace-nowrap">
                      {books}
                      {goalOf(year) && (
                        <>
                          <span className="sr-only"> of a goal of </span>
                          <span aria-hidden>/</span>
                          {goalOf(year)?.books}
                        </>
                      )}
                    </td>
                    <td className="py-1.5 pl-4 text-right font-semibold">{pages}</td>
                    {hasTimes && <td className="py-1.5 pl-4 text-right font-semibold whitespace-nowrap">{formatHours(minutes)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-5 text-sm">
          {goals.length > 0 && 'The number after the slash is the goal of that year. '}
          Books without a page count are left out of pages and pace. Time and pages per hour come from reading sessions with a
          duration.
        </p>
      </section>
    </>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div data-pond="calm" className="on-water flex flex-col-reverse justify-end gap-3">
      <dt>{label}</dt>
      <dd className="font-heading text-[clamp(3.5rem,6vw,6rem)] leading-[0.8] font-bold">{value}</dd>
    </div>
  )
}
