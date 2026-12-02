import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MapPin, PackageOpen, Pencil, Star } from 'lucide-react'
import { api } from '@/data'
import { useAsync } from '@/hooks/useAsync'
import { ScreenHeader } from '@/components/ScreenHeader'
import { Avatar } from '@/components/Avatar'
import { XpBar } from '@/components/XpBar'
import { ListingCard, ListingCardSkeleton } from '@/components/ListingCard'
import { EmptyState } from '@/components/EmptyState'
import { ReviewCard } from '@/components/ReviewCard'
import { useCurrentUser } from '@/components/CurrentUser'
import { PlanBadge } from '@/components/plans/PlanBadge'
import { ProfilePlanCard } from '@/components/plans/ProfilePlanCard'
import { useToast } from '@/components/Toast'
import type { PlanId } from '@/data'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export function ProfileScreen() {
  const { me, loading: meLoading, refresh } = useCurrentUser()
  const toast = useToast()
  const [tab, setTab] = useState<'listings' | 'reviews'>('listings')
  const { data: listings, loading: lLoading } = useAsync(
    () => (me ? api.getListings({ user_id: me.id }) : Promise.resolve([])),
    [me?.id],
  )
  const { data: reviews, loading: rLoading } = useAsync(
    () => (me ? api.getReviews(me.id) : Promise.resolve([])),
    [me?.id],
  )

  async function resetDemo() {
    if (!confirm('Reset all demo data? Swipes, matches, chats and new listings will be gone.')) return
    await api.resetDemoData?.()
    location.reload()
  }

  async function demoPlan(plan: PlanId) {
    await api.setDemoPlan?.(plan)
    await refresh()
    toast(`Demo: you’re on ${plan === 'free' ? 'Free' : plan === 'plus' ? 'swap’d+' : 'Premium'} now`)
  }

  if (meLoading || !me) {
    return (
      <>
        <ScreenHeader title="Profile" />
        <div className="space-y-4 p-4">
          <Skeleton className="h-20 w-20 rounded-full" />
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-16 w-full" />
        </div>
      </>
    )
  }

  return (
    <>
      <ScreenHeader
        title="Profile"
        right={
          <Link to="/profile/edit" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <Pencil size={16} strokeWidth={2} /> Edit
          </Link>
        }
      />
      <main className="space-y-5 px-4">
        <div className="flex items-center gap-4">
          <Avatar user={me} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl">{me.name}</h1>
              <PlanBadge plan={me.plan} />
            </div>
            <p className="flex items-center gap-1 text-sm text-ink-muted">
              <MapPin size={14} strokeWidth={2} /> {me.district}
            </p>
          </div>
        </div>
        {me.bio ? (
          <p>{me.bio}</p>
        ) : (
          <Link to="/profile/edit" className="block text-sm font-bold text-ink-muted underline-offset-4 hover:underline">
            + Add a bio so people know what you swap
          </Link>
        )}

        <Card className="p-4">
          <XpBar xp={me.xp} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge variant="reward">🌱 Plant Parent</Badge>
            <Badge variant="reward">🔁 First Swap</Badge>
          </div>
        </Card>

        <ProfilePlanCard plan={me.plan} />

        <div className="grid grid-cols-3 gap-3 text-center">
          {[
            { value: me.swaps_count, label: 'Swaps' },
            { value: me.rating_count ? me.rating_avg.toFixed(1) : '–', label: `Rating (${me.rating_count})` },
            { value: listings?.length ?? '–', label: 'Listings' },
          ].map((s) => (
            <Card key={s.label} className="py-3">
              <p className="font-display text-2xl font-extrabold">{s.value}</p>
              <p className="text-xs font-bold text-ink-muted">{s.label}</p>
            </Card>
          ))}
        </div>

        <div className="flex gap-6 border-b border-line">
          {(['listings', 'reviews'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                '-mb-px border-b-2 pb-2 font-bold capitalize',
                tab === t ? 'border-pink text-ink' : 'border-transparent text-ink-muted',
              )}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'listings' &&
          (lLoading ? (
            <div className="grid grid-cols-2 gap-3">
              <ListingCardSkeleton />
              <ListingCardSkeleton />
            </div>
          ) : listings?.length ? (
            <div className="grid grid-cols-2 gap-3">
              {listings.map((l) => <ListingCard key={l.id} listing={l} me={me} />)}
            </div>
          ) : (
            <EmptyState icon={<PackageOpen size={28} />} title="No listings yet" text="Post your first one and earn XP." />
          ))}

        {tab === 'reviews' &&
          (rLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : reviews?.length ? (
            <ul className="space-y-3">
              {reviews.map((r) => (
                <li key={r.id}>
                  <ReviewCard review={r} meId={me.id} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<Star size={28} />} title="No reviews yet" />
          ))}

        {api.resetDemoData && (
          <div className="flex flex-col items-center gap-3 pb-4 pt-8">
            {api.setDemoPlan && (
              <div className="flex items-center gap-2 text-xs font-bold text-ink-muted/70">
                Demo plan:
                <div role="radiogroup" aria-label="Demo plan" className="flex gap-1">
                  {(['free', 'plus', 'premium'] as const).map((p) => (
                    <button
                      key={p}
                      role="radio"
                      aria-checked={me.plan === p}
                      onClick={() => demoPlan(p)}
                      className={cn(
                        'h-7 rounded-full border px-2.5',
                        me.plan === p ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink-muted',
                      )}
                    >
                      {p === 'free' ? 'Free' : p === 'plus' ? '+' : 'Premium'}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button onClick={resetDemo} className="text-xs font-bold text-ink-muted/70 underline-offset-4 hover:underline">
              Reset demo
            </button>
          </div>
        )}
      </main>
    </>
  )
}
