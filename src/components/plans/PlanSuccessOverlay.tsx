import { useEffect, useRef } from 'react'
import { Check, Crown } from 'lucide-react'
import type { PaidPlanId } from '@/data'
import { cn } from '@/lib/utils'
import { Button } from '../ui/button'
import { PlusMark } from './PlanBadge'

const PERKS: Record<PaidPlanId, string[]> = {
  plus: ['Unlimited swipes', 'Full Explore: map, search, filters', '8 boosts every month'],
  premium: ['Unlimited swipes', 'Full Explore: map, search, filters', 'Unlimited boosts', 'See who liked your stuff'],
}

/** Vollbild nach dem Kauf (Aufbau wie MatchOverlay). Premium = Ink + Gold-Foil mit Glanz. */
export function PlanSuccessOverlay({ plan, onClose }: { plan: PaidPlanId; onClose: () => void }) {
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    btn.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const premium = plan === 'premium'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-success-title"
      className={cn(
        'pt-safe pb-safe fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center',
        premium ? 'bg-ink text-white' : 'bg-pink-tint text-ink',
      )}
    >
      <div className="w-full max-w-sm motion-safe:animate-[match-in_.35s_cubic-bezier(.2,1.4,.4,1)]">
        {premium ? (
          <span className="foil shine mx-auto flex h-24 w-24 items-center justify-center rounded-full border-2 border-premium-light">
            <Crown size={44} strokeWidth={2} />
          </span>
        ) : (
          <span className="pop mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-ink">
            <PlusMark light className="text-2xl" />
          </span>
        )}

        <h1 id="plan-success-title" className={cn('mt-6 font-display text-4xl font-extrabold leading-tight', premium && 'text-premium')}>
          {premium ? 'Welcome to Premium' : (
            <>
              You’re <PlusMark className="text-4xl" />
            </>
          )}
        </h1>
        <p className={cn('mt-2', premium ? 'text-white/70' : 'text-ink-muted')}>All set. Here’s what you’ve got:</p>

        <ul className="mx-auto mt-6 max-w-xs space-y-2 text-left">
          {PERKS[plan].map((p) => (
            <li key={p} className="flex items-center gap-3 font-bold">
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                  premium ? 'border border-premium text-premium' : 'bg-green text-ink',
                )}
              >
                <Check size={14} strokeWidth={3} />
              </span>
              {p}
            </li>
          ))}
        </ul>

        <Button ref={btn} size="lg" variant={premium ? 'premium' : 'primary'} className="mt-8 w-full" onClick={onClose}>
          Let’s swap
        </Button>
        <p className={cn('mt-3 text-xs', premium ? 'text-white/50' : 'text-ink-muted')}>Demo – no real money.</p>
      </div>
    </div>
  )
}
