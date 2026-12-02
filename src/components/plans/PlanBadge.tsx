import { Crown } from 'lucide-react'
import type { PlanId } from '@/data'
import { cn } from '@/lib/utils'

/** Wortmarke "swap'd+": Ink, Apostroph + Plus pink (wie das Logo). */
export function PlusMark({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn('font-display font-extrabold tracking-tight', light ? 'text-white' : 'text-ink', className)}>
      swap<span className={light ? 'text-pink-dark' : 'text-pink'}>’</span>d<span className={light ? 'text-pink-dark' : 'text-pink'}>+</span>
    </span>
  )
}

/** Badge neben dem Namen. swap'd+ = Ink mit pinkem "+", Premium = Gold-Foil mit Glanz. Free = nichts. */
export function PlanBadge({ plan, className }: { plan: PlanId | undefined; className?: string }) {
  if (plan === 'plus') {
    return (
      <span
        className={cn('inline-flex h-6 shrink-0 items-center rounded-full bg-ink px-2.5 text-xs', className)}
        aria-label="swap’d+ member"
      >
        <PlusMark light />
      </span>
    )
  }
  if (plan === 'premium') {
    return (
      <span
        className={cn(
          'foil shine inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-premium-dark px-2.5 font-display text-xs font-extrabold',
          className,
        )}
        aria-label="Premium member"
      >
        <Crown size={12} strokeWidth={2.5} /> Premium
      </span>
    )
  }
  return null
}
