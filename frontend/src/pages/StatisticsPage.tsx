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
      <PageHeading title="Statistics" />
      <dl className="grid min-[20rem]:grid-cols-2 lg:grid-cols-4">
        <Figure className="surface-vivid" label="Current streak" value={days(currentStreak)} />
        <Figure className="surface-pale" label="Longest streak" value={days(longestStreak)} />
        <Figure
          className="surface-pale lg:surface-vivid"
          label="Pages per reading day"
          value={pace === null ? '–' : String(pace)}
        />
        <Figure
          className="surface-vivid lg:surface-pale"
          label="Pages per hour"
          value={pagesPerHour === null ? '–' : String(pagesPerHour)}
        />
      </dl>
      <GoalSection />
      <section data-block className="surface-pale block-space">
        <h2 className="lead-text">By year</h2>
        {years.length === 0 ? (
          <p className="mt-4">Nothing yet. Finish a book or log some reading.</p>
        ) : (
          // Large text can make it wider than the page.
          <div className="mt-5 max-w-4xl overflow-x-auto">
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
              <tbody className="strong-text text-xl leading-none tabular-nums">
                {years.map(({ year, books, pages, minutes }) => (
                  <tr key={year}>
                    <th scope="row" className="py-1.5 pr-4 font-[inherit]">
                      {year}
                    </th>
                    <td className="w-full py-1.5">
                      <div className="bg-vivid h-7" style={{ width: `${(books / Math.max(most, 1)) * 100}%` }} />
                    </td>
                    <td className="py-1.5 pl-3 whitespace-nowrap">
                      {books}
                      {goalOf(year) && (
                        <>
                          <span className="sr-only"> of a goal of </span>
                          <span aria-hidden>/</span>
                          {goalOf(year)?.books}
                        </>
                      )}
                    </td>
                    <td className="py-1.5 pl-4 text-right">{pages}</td>
                    {hasTimes && <td className="py-1.5 pl-4 text-right whitespace-nowrap">{formatHours(minutes)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-5 max-w-4xl text-sm">
          {goals.length > 0 && 'The number after the slash is the goal of that year. '}
          Books without a page count are left out of pages and pace. Time and pages per hour come from reading sessions with a
          duration.
        </p>
      </section>
    </>
  )
}

function Figure({ label, value, className }: { label: string; value: string; className: string }) {
  return (
    <div data-block className={`block-space @container flex flex-col-reverse justify-end gap-3 ${className}`}>
      <dt>{label}</dt>
      <dd className="text-[min(17cqi,4.5rem)] leading-none font-extrabold tracking-[-0.09em] [font-stretch:112%]">{value}</dd>
    </div>
  )
}
