import { PortfolioLink } from '@/components/PortfolioLink'
import { START } from '@/departure'
import { useIsOffline } from '@/lib/connection'

/** Whose site this is, for whoever did not come from samuelming.ch. */
export function OwnerName() {
  // The link would lead nowhere.
  if (useIsOffline()) return 'Samuel Ming'
  return (
    <PortfolioLink to={START} className="whitespace-nowrap underline decoration-2 underline-offset-4 hover:decoration-4">
      Samuel Ming
    </PortfolioLink>
  )
}
