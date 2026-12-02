import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Rocket } from 'lucide-react'
import { api, BOOST_HOURS, BOOST_PACKS, type BoostBalance, type BoostPack, type PlanId } from '@/data'
import { formatPrice, plusUrl } from '@/lib/plans'
import { cn } from '@/lib/utils'
import { useToast } from '../Toast'
import { Sheet } from '../ui/sheet'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Boosts kaufen (Fake-Kauf). Gekaufte Boosts verfallen nie. */
export function BoostSheet({
  open,
  onClose,
  plan,
  empty,
  onBought,
}: {
  open: boolean
  onClose: () => void
  plan: PlanId
  /** true = kein Guthaben mehr (anderer Text) */
  empty: boolean
  onBought: (b: BoostBalance) => void
}) {
  const toast = useToast()
  const [buying, setBuying] = useState<BoostPack['id'] | null>(null)

  async function buy(pack: BoostPack) {
    setBuying(pack.id)
    try {
      const [res] = await Promise.all([api.buyBoosts(pack.id), wait(1000)])
      toast(`+${pack.qty} boost${pack.qty > 1 ? 's' : ''} added`)
      onBought(res.balance)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That didn’t go through')
    } finally {
      setBuying(null)
    }
  }

  return (
    <Sheet open={open} onClose={buying ? () => {} : onClose} title={empty ? 'Out of boosts' : 'Get boosts'}>
      <p className="text-ink-muted">
        A boost puts your listing first in everyone’s deck and Explore for {BOOST_HOURS} h. Bought boosts never expire.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {BOOST_PACKS.map((pack) => (
          <button
            key={pack.id}
            onClick={() => buy(pack)}
            disabled={!!buying}
            className={cn(
              'pop relative flex flex-col items-center rounded-md bg-white p-4 disabled:opacity-60',
              pack.qty > 1 && 'border-pink',
            )}
          >
            {pack.qty > 1 && (
              <span className="absolute -top-3 rounded-full bg-pink px-2.5 py-0.5 text-xs font-bold text-white">Save 40%</span>
            )}
            <span className="flex items-center gap-1.5 font-display text-3xl font-extrabold">
              <Rocket size={22} strokeWidth={2.25} /> {pack.qty}
            </span>
            <span className="text-sm text-ink-muted">boost{pack.qty > 1 ? 's' : ''}</span>
            <span className="mt-2 font-bold">
              {buying === pack.id ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 size={16} className="motion-safe:animate-spin" /> Paying…
                </span>
              ) : (
                formatPrice(pack.price_cents)
              )}
            </span>
          </button>
        ))}
      </div>

      {plan !== 'premium' && (
        <Link to={plusUrl('boost')} className="mt-5 block rounded-md bg-ink p-3 text-center text-sm font-bold text-white">
          {plan === 'free' ? 'Get 8 boosts every month with swap’d+' : 'Unlimited boosts with Premium'}
        </Link>
      )}
      <p className="mt-3 text-center text-xs text-ink-muted">Demo – no real money.</p>
    </Sheet>
  )
}
