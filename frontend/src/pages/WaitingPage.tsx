import { OwnerPage } from '@/components/OwnerPage'
import { PageHeading } from '@/components/Page'
import { WaitingEntries } from '@/components/WaitingEntries'
import { useIsOwner } from '@/lib/queries'
import { useWaiting } from '@/lib/waiting'

/** Everything recorded without a connection that is not saved yet. */
export function WaitingPage() {
  const waiting = useWaiting()
  const isOwner = useIsOwner()
  return (
    <OwnerPage>
      <PageHeading title="Waiting" />
      <section aria-label="Waiting entries" data-block className="surface-pale block-space">
        {isOwner && (
          <p className="max-w-prose">
            {waiting.length === 0
              ? 'Nothing is waiting. Everything is saved.'
              : 'Recorded on this device. The app sends it as soon as it is open and has a connection.'}
          </p>
        )}
        <WaitingEntries entries={waiting} isOwner={isOwner} withBook className="mt-10 max-w-prose" />
      </section>
    </OwnerPage>
  )
}
