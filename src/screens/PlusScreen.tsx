import { useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, Crown, Minus } from 'lucide-react'
import { api, PLANS, type BillingPeriod, type PaidPlanId, type PlanId } from '@/data'
import { useAsync } from '@/hooks/useAsync'
import { formatDate, formatPrice, PAYWALL_COPY, PERIOD_SHORT, UPSELL_FROM, type UpsellFrom } from '@/lib/plans'
import { cn } from '@/lib/utils'
import { ScreenHeader } from '@/components/ScreenHeader'
import { useCurrentUser } from '@/components/CurrentUser'
import { useToast } from '@/components/Toast'
import { PlusMark } from '@/components/plans/PlanBadge'
import { CheckoutSheet } from '@/components/plans/CheckoutSheet'
import { PlanSuccessOverlay } from '@/components/plans/PlanSuccessOverlay'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'

const PERKS: Record<PlanId, string[]> = {
  free: ['15 swipes a day', 'Explore preview (6 nearest)', 'Post, match & chat for free'],
  plus: ['Unlimited swipes', 'Full Explore: map, search, filters', '8 boosts every month', 'swap’d+ badge'],
  premium: ['Everything in swap’d+', 'Unlimited boosts', 'See who liked your stuff', 'Gold Premium badge'],
}

/** Nach dem Kauf: zurück dahin, wo es herkam. */
const AFTER_SUCCESS: Record<UpsellFrom, string> = {
  swipes: '/',
  explore: '/explore',
  likes: '/chats',
  boost: '/profile',
  profile: '/profile',
}

const yearlyPerMonth = (plan: PaidPlanId) => formatPrice(Math.round(PLANS[plan].price_cents.year / 12))

/** Paywall /plus?from=swipes|explore|likes|boost|profile – auch "Manage" (Wechseln, Kündigen). */
export function PlusScreen() {
  const navigate = useNavigate()
  const toast = useToast()
  const { refresh } = useCurrentUser()
  const [params] = useSearchParams()
  const fromParam = params.get('from') as UpsellFrom | null
  const from: UpsellFrom = fromParam && (UPSELL_FROM as readonly string[]).includes(fromParam) ? fromParam : 'profile'
  const copy = PAYWALL_COPY[from]

  const { data: sub, loading, setData: setSub } = useAsync(() => api.getSubscription(), [])
  const [period, setPeriod] = useState<BillingPeriod>('month')
  const [picked, setPicked] = useState<PaidPlanId | null>(null)
  const [checkout, setCheckout] = useState(false)
  const [success, setSuccess] = useState<PaidPlanId | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const currentPlan: PlanId = sub?.plan ?? 'free'
  // Vorauswahl: likes → Premium, sonst swap'd+. Wer schon + hat, landet bei Premium.
  const selected: PaidPlanId = picked ?? (sub?.plan === 'plus' && copy.preselect === 'plus' ? 'premium' : copy.preselect)
  const isCurrent = sub && sub.status === 'active' && sub.plan === selected && sub.period === period
  const renewing = sub && sub.status === 'cancelled' && sub.plan === selected

  async function cancel() {
    setCancelling(true)
    try {
      setSub(await api.cancelSubscription())
      setCancelOpen(false)
      toast('Cancelled. Your plan runs until it ends.')
      refresh()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t cancel')
    } finally {
      setCancelling(false)
    }
  }

  const price = PLANS[selected].price_cents[period]
  const ctaLabel = isCurrent
    ? 'Your current plan'
    : `${renewing ? 'Renew' : sub ? 'Switch to' : 'Get'} ${PLANS[selected].name} · ${formatPrice(price)}/${PERIOD_SHORT[period]}`

  return (
    <div className="pb-36">
      <ScreenHeader back />
      <main className="space-y-6 px-4">
        <div>
          <PlusMark className="text-lg" />
          <h1 className="mt-1 text-4xl leading-tight">{copy.title}</h1>
          <p className="mt-2 text-ink-muted">{copy.text}</p>
        </div>

        {/* Monthly / Yearly */}
        <div role="radiogroup" aria-label="Billing" className="grid grid-cols-2 rounded-full border-2 border-ink bg-white p-1">
          {(['month', 'year'] as const).map((p) => (
            <button
              key={p}
              role="radio"
              aria-checked={period === p}
              onClick={() => setPeriod(p)}
              className={cn(
                'inline-flex h-9 items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-colors',
                period === p ? 'bg-ink text-white' : 'text-ink-muted',
              )}
            >
              {p === 'month' ? 'Monthly' : 'Yearly'}
              {p === 'year' && (
                <span className={cn('rounded-full px-2 py-0.5 text-[11px]', period === p ? 'bg-pink text-white' : 'bg-pink-tint text-pink')}>
                  2 months free
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Plan-Karten */}
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-28 w-full rounded-md" />
            <Skeleton className="h-40 w-full rounded-md" />
            <Skeleton className="h-40 w-full rounded-md" />
          </div>
        ) : (
          <div role="radiogroup" aria-label="Plan" className="space-y-4">
            <PlanCard plan="free" period={period} current={currentPlan === 'free'} sub={null} />
            <PlanCard
              plan="plus"
              period={period}
              selected={selected === 'plus'}
              onSelect={() => setPicked('plus')}
              current={currentPlan === 'plus'}
              sub={sub ?? null}
            />
            <PlanCard
              plan="premium"
              period={period}
              selected={selected === 'premium'}
              onSelect={() => setPicked('premium')}
              current={currentPlan === 'premium'}
              sub={sub ?? null}
            />
          </div>
        )}

        <CompareTable />

        {sub && sub.status === 'active' && (
          <div className="text-center">
            <Button variant="ghost" size="sm" onClick={() => setCancelOpen(true)}>
              Cancel {PLANS[sub.plan].name}
            </Button>
          </div>
        )}

        <p className="pb-2 text-center text-xs text-ink-muted">Demo – no real money. Cancel anytime.</p>
      </main>

      {/* Sticky CTA */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-lg p-4">
          <Button
            size="lg"
            variant={selected === 'premium' ? 'premium' : 'primary'}
            className="w-full"
            disabled={loading || !!isCurrent}
            onClick={() => setCheckout(true)}
          >
            {ctaLabel}
          </Button>
        </div>
      </div>

      <CheckoutSheet
        plan={selected}
        period={period}
        open={checkout}
        onClose={() => setCheckout(false)}
        onDone={(s) => {
          setCheckout(false)
          setSub(s)
          setSuccess(s.plan)
          refresh()
        }}
      />

      {sub && (
        <Sheet open={cancelOpen} onClose={() => setCancelOpen(false)} title={`Cancel ${PLANS[sub.plan].name}?`}>
          <p className="text-ink-muted">
            You keep everything until <b className="text-ink">{formatDate(sub.renews_at)}</b>. After that you’re back on Free:
            15 swipes a day and the Explore preview.
          </p>
          <Button size="lg" className="mt-5 w-full" onClick={() => setCancelOpen(false)}>
            Keep my plan
          </Button>
          <Button variant="ghost" className="mt-2 w-full" onClick={cancel} disabled={cancelling}>
            {cancelling ? 'Cancelling…' : 'Cancel anyway'}
          </Button>
        </Sheet>
      )}

      {success && <PlanSuccessOverlay plan={success} onClose={() => navigate(AFTER_SUCCESS[from], { replace: true })} />}
    </div>
  )
}

function PlanCard({
  plan,
  period,
  selected,
  onSelect,
  current,
  sub,
}: {
  plan: PlanId
  period: BillingPeriod
  selected?: boolean
  onSelect?: () => void
  current: boolean
  sub: { status: 'active' | 'cancelled'; renews_at: string; period: BillingPeriod } | null
}) {
  const premium = plan === 'premium'
  const p = PLANS[plan]
  const status =
    current && sub ? (sub.status === 'cancelled' ? `Ends ${formatDate(sub.renews_at)}` : `Renews ${formatDate(sub.renews_at)}`) : null

  const title = plan === 'plus' ? <PlusMark className="text-2xl" light={false} /> : premium ? (
    <span className="inline-flex items-center gap-2 font-display text-2xl font-extrabold text-premium">
      <Crown size={22} strokeWidth={2.25} /> Premium
    </span>
  ) : (
    <span className="font-display text-2xl font-extrabold">Free</span>
  )

  const priceLine =
    plan === 'free' ? (
      <span className="font-display text-xl font-extrabold">€0</span>
    ) : (
      <span className="text-right">
        <span className="font-display text-xl font-extrabold">
          {formatPrice(p.price_cents[period])}
          <span className={cn('text-sm', premium ? 'text-white/60' : 'text-ink-muted')}>/{PERIOD_SHORT[period]}</span>
        </span>
        {period === 'year' && (
          <span className={cn('block text-xs', premium ? 'text-white/60' : 'text-ink-muted')}>
            {yearlyPerMonth(plan as PaidPlanId)}/mo
          </span>
        )}
      </span>
    )

  const body: ReactNode = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {title}
          {(current || status) && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold">
              {current && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5',
                    premium ? 'border border-premium text-premium' : 'bg-ink text-white',
                  )}
                >
                  Current
                </span>
              )}
              {status && <span className={premium ? 'text-white/70' : 'text-ink-muted'}>{status}</span>}
            </p>
          )}
        </div>
        {priceLine}
      </div>
      <ul className="mt-3 space-y-1.5">
        {PERKS[plan].map((perk) => (
          <li key={perk} className={cn('flex items-center gap-2 text-sm', premium ? 'text-white' : 'text-ink')}>
            <Check size={16} strokeWidth={2.5} className={cn('shrink-0', premium ? 'text-premium' : plan === 'plus' ? 'text-pink' : 'text-ink-muted')} />
            {perk}
          </li>
        ))}
      </ul>
    </>
  )

  if (plan === 'free') {
    return <div className="rounded-md border border-line bg-white p-4">{body}</div>
  }

  return (
    <button
      role="radio"
      aria-checked={!!selected}
      onClick={onSelect}
      className={cn(
        'relative block w-full rounded-md border-2 p-4 text-left transition-[transform,box-shadow] duration-100',
        premium ? 'shine border-premium bg-ink text-white' : 'border-pink bg-white text-ink',
        selected ? 'shadow-pop -translate-y-0.5' : 'opacity-90',
        premium && selected && 'outline outline-2 outline-offset-2 outline-premium',
        !premium && selected && 'outline outline-2 outline-offset-2 outline-pink',
      )}
    >
      {plan === 'plus' && (
        <span className="absolute -top-3 left-4 rounded-full bg-pink px-3 py-0.5 text-xs font-bold text-white">Recommended</span>
      )}
      {body}
    </button>
  )
}

function CompareTable() {
  const yes = <Check size={16} strokeWidth={2.5} className="mx-auto" aria-label="Yes" />
  const no = <Minus size={16} strokeWidth={2} className="mx-auto text-ink-muted/60" aria-label="No" />
  const rows: [string, ReactNode, ReactNode, ReactNode][] = [
    ['Swipes a day', '15', '∞', '∞'],
    ['Explore', 'Preview', yes, yes],
    ['Boosts', no, '8/mo', '∞'],
    ['Who liked you', 'Count', 'Count', yes],
    ['Badge', no, yes, yes],
    ['Ring swap priority', no, 'Soon', 'Soon'],
  ]
  return (
    <div className="overflow-hidden rounded-md border border-line bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-xs">
            <th className="p-3 text-left font-bold text-ink-muted">Compare</th>
            <th className="w-16 p-3 font-bold">Free</th>
            <th className="w-16 p-3">
              <PlusMark />
            </th>
            <th className="w-20 p-3 font-bold">Premium</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(([label, ...cells]) => (
            <tr key={label}>
              <td className="p-3 font-bold">{label}</td>
              {cells.map((c, i) => (
                <td key={i} className="p-3 text-center font-bold">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
