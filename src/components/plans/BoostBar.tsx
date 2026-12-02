import { useState } from 'react'
import { Rocket } from 'lucide-react'
import { api, isApiError, type Listing, type PlanId } from '@/data'
import { useAsync } from '@/hooks/useAsync'
import { timeLeft } from '@/lib/plans'
import { useToast } from '../Toast'
import { Button } from '../ui/button'
import { BoostSheet } from './BoostSheet'

/** Unten auf dem eigenen Inserat: "Boost this listing" bzw. "Boosted · 18 h left". */
export function BoostBar({ listing, plan, onBoosted }: { listing: Listing; plan: PlanId; onBoosted: () => void }) {
  const toast = useToast()
  const { data: balance, setData: setBalance, reload } = useAsync(() => api.getBoostBalance(), [plan])
  const [sheet, setSheet] = useState(false)
  const [boosting, setBoosting] = useState(false)

  const unlimited = balance?.plan_left === null
  const total = balance ? (balance.plan_left ?? 0) + balance.purchased : 0
  const empty = !!balance && !unlimited && total === 0
  const active = listing.boosted_until && new Date(listing.boosted_until).getTime() > Date.now()

  async function boost() {
    if (empty) return setSheet(true)
    setBoosting(true)
    try {
      await api.boostListing(listing.id)
      toast('Boosted for 24 h 🚀')
      reload()
      onBoosted()
    } catch (e) {
      if (isApiError(e, 'no_boosts')) setSheet(true)
      else toast(e instanceof Error ? e.message : 'Couldn’t boost that')
    } finally {
      setBoosting(false)
    }
  }

  if (listing.status !== 'active') return null

  return (
    <>
      {active ? (
        <Button size="lg" variant="outline" className="w-full" disabled>
          <Rocket size={20} strokeWidth={2.25} /> Boosted · {timeLeft(listing.boosted_until!)}
        </Button>
      ) : (
        <Button size="lg" className="w-full" onClick={boost} disabled={!balance || boosting}>
          <Rocket size={20} strokeWidth={2.25} /> {boosting ? 'Boosting…' : 'Boost this listing'}
        </Button>
      )}
      <p className="mt-2 flex items-center justify-center gap-2 text-sm text-ink-muted">
        {balance && (unlimited ? 'Unlimited boosts' : `${total} boost${total === 1 ? '' : 's'} left`)}
        {plan !== 'premium' && (
          <>
            <span aria-hidden>·</span>
            <button onClick={() => setSheet(true)} className="font-bold text-ink underline-offset-4 hover:underline">
              Buy boosts
            </button>
          </>
        )}
      </p>
      <BoostSheet
        open={sheet}
        onClose={() => setSheet(false)}
        plan={plan}
        empty={empty}
        onBought={(b) => {
          setBalance(b)
          setSheet(false)
        }}
      />
    </>
  )
}
