import { Link } from 'react-router-dom'
import { Crown, Rocket } from 'lucide-react'
import { api, PLANS, type PlanId } from '@/data'
import { useAsync } from '@/hooks/useAsync'
import { formatDate, plusUrl } from '@/lib/plans'
import { cn } from '@/lib/utils'
import { buttonVariants } from '../ui/button'
import { Skeleton } from '../ui/skeleton'
import { PlusMark } from './PlanBadge'

/** Plan-Karte im Profil (unter der XP-Karte). Free = Upsell, Abo = Status + Boosts + Manage. */
export function ProfilePlanCard({ plan }: { plan: PlanId }) {
  const { data, loading } = useAsync(
    () => Promise.all([api.getSubscription(), api.getBoostBalance()]).then(([sub, balance]) => ({ sub, balance })),
    [plan],
  )

  if (loading && !data) return <Skeleton className="h-36 w-full rounded-md" />

  if (plan === 'free' || !data?.sub) {
    return (
      <div className="rounded-md bg-ink p-4 text-white">
        <PlusMark light className="text-2xl" />
        <p className="mt-1 text-sm text-white/70">Unlimited swipes, the full Explore map and 8 boosts every month.</p>
        <Link to={plusUrl('profile')} className={cn(buttonVariants({ size: 'sm' }), 'mt-4 border-white shadow-none')}>
          See plans
        </Link>
      </div>
    )
  }

  const { sub, balance } = data
  const premium = sub.plan === 'premium'
  const perPeriod = PLANS[sub.plan].boosts_per_period
  const boosts = balance.plan_left === null ? '∞' : `${balance.plan_left} / ${perPeriod}`

  return (
    <div className={cn('rounded-md bg-ink p-4 text-white', premium && 'shine border-2 border-premium')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          {premium ? (
            <span className="inline-flex items-center gap-2 font-display text-2xl font-extrabold text-premium">
              <Crown size={22} strokeWidth={2.25} /> Premium
            </span>
          ) : (
            <PlusMark light className="text-2xl" />
          )}
          <p className="mt-0.5 text-sm text-white/70">
            {sub.status === 'cancelled' ? 'Ends' : 'Renews'} {formatDate(sub.renews_at)}
          </p>
        </div>
        <Link
          to={plusUrl('profile')}
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'relative z-[2] shadow-none')}
        >
          Manage
        </Link>
      </div>
      <div className="mt-4 flex items-center gap-2 text-sm">
        <Rocket size={16} strokeWidth={2} className={premium ? 'text-premium' : 'text-pink-dark'} />
        <span className="font-display text-lg font-extrabold">{boosts}</span>
        <span className="text-white/70">boosts left{balance.purchased > 0 && ` · +${balance.purchased} bought`}</span>
      </div>
    </div>
  )
}
