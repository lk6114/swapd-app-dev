import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api, PLANS, type BillingPeriod, type PaidPlanId, type Subscription } from '@/data'
import { formatDate, formatPrice, PERIOD_SHORT } from '@/lib/plans'
import { useToast } from '../Toast'
import { Button } from '../ui/button'
import { Sheet } from '../ui/sheet'
import { PlanBadge, PlusMark } from './PlanBadge'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Fake-Checkout: Zusammenfassung → "Pay (demo)" → 1 s laden → fertig. Kein echtes Geld. */
export function CheckoutSheet({
  plan,
  period,
  open,
  onClose,
  onDone,
}: {
  plan: PaidPlanId
  period: BillingPeriod
  open: boolean
  onClose: () => void
  onDone: (sub: Subscription) => void
}) {
  const toast = useToast()
  const [paying, setPaying] = useState(false)
  const price = PLANS[plan].price_cents[period]
  const renews = new Date()
  if (period === 'month') renews.setMonth(renews.getMonth() + 1)
  else renews.setFullYear(renews.getFullYear() + 1)

  async function pay() {
    setPaying(true)
    try {
      const [res] = await Promise.all([api.subscribe(plan, period), wait(1000)])
      onDone(res.subscription)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Payment didn’t go through')
    } finally {
      setPaying(false)
    }
  }

  const rows: [string, React.ReactNode][] = [
    ['Plan', plan === 'plus' ? <PlusMark /> : <PlanBadge plan="premium" />],
    ['Billing', period === 'month' ? 'Monthly' : 'Yearly'],
    ['Renews', formatDate(renews.toISOString())],
  ]

  return (
    <Sheet open={open} onClose={paying ? () => {} : onClose} title="Checkout">
      <dl className="divide-y divide-line rounded-md border border-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between px-4 py-3">
            <dt className="text-sm text-ink-muted">{k}</dt>
            <dd className="font-bold">{v}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between px-4 py-3">
          <dt className="font-bold">Total</dt>
          <dd className="font-display text-2xl font-extrabold">
            {formatPrice(price)}
            <span className="text-base text-ink-muted">/{PERIOD_SHORT[period]}</span>
          </dd>
        </div>
      </dl>

      <Button
        size="lg"
        variant={plan === 'premium' ? 'premium' : 'primary'}
        className="mt-5 w-full"
        onClick={pay}
        disabled={paying}
      >
        {paying ? (
          <>
            <Loader2 size={20} strokeWidth={2.5} className="motion-safe:animate-spin" /> Processing…
          </>
        ) : (
          `Pay ${formatPrice(price)} (demo)`
        )}
      </Button>
      <p className="mt-3 text-center text-xs text-ink-muted">Demo – no real money. Cancel anytime.</p>
    </Sheet>
  )
}
