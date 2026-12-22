import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Notice, Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { ApiError, type Statistics } from '@/lib/api'
import { sessionQuery, statisticsQuery } from '@/lib/queries'

export function StatisticsPage() {
  const session = useQuery(sessionQuery)
  const isOwner = session.data?.owner ?? false
  const statistics = useQuery({ ...statisticsQuery, enabled: isOwner })
  const loggedOut =
    session.data?.owner === false || (statistics.error instanceof ApiError && statistics.error.status === 401)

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

function Figures({ statistics: { years, currentStreak, longestStreak, pace } }: { statistics: Statistics }) {
  return (
    <div className="w-full max-w-xl">
      <h1 className="font-heading text-4xl">Statistics</h1>
      <dl className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-3">
        <Figure label="Current streak" value={days(currentStreak)} />
        <Figure label="Longest streak" value={days(longestStreak)} />
        <Figure label="Pages per reading day" value={pace === null ? '–' : String(pace)} />
      </dl>
      <h2 className="font-heading mt-10 border-t pt-8 text-2xl">By year</h2>
      {years.length === 0 ? (
        <p className="text-muted-foreground mt-2">Nothing yet. Finish a book or log some reading.</p>
      ) : (
        <table className="mt-4 w-full text-left">
          <thead className="text-muted-foreground text-sm">
            <tr className="border-b">
              <th scope="col" className="py-2 font-normal">
                Year
              </th>
              <th scope="col" className="py-2 text-right font-normal">
                Books
              </th>
              <th scope="col" className="py-2 text-right font-normal">
                Pages
              </th>
            </tr>
          </thead>
          <tbody className="divide-y tabular-nums">
            {years.map(({ year, books, pages }) => (
              <tr key={year}>
                <th scope="row" className="py-2 font-normal">
                  {year}
                </th>
                <td className="py-2 text-right">{books}</td>
                <td className="py-2 text-right">{pages}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-muted-foreground mt-4 text-sm">Books without a page count are left out of pages and pace.</p>
    </div>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="font-heading text-3xl">{value}</dd>
    </div>
  )
}
