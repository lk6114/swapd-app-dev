import type { BillingPeriod, PaidPlanId } from '@/data'

/** Woher jemand auf die Paywall kommt (Query ?from=…). Steuert Headline + Vorauswahl. */
export const UPSELL_FROM = ['swipes', 'explore', 'likes', 'boost', 'profile'] as const
export type UpsellFrom = (typeof UPSELL_FROM)[number]

export const plusUrl = (from: UpsellFrom) => `/plus?from=${from}`

/** Paywall-Headline je Einstieg. likes → Premium vorausgewählt, sonst swap'd+. */
export const PAYWALL_COPY: Record<UpsellFrom, { title: string; text: string; preselect: PaidPlanId }> = {
  swipes: { title: 'Keep swiping', text: 'Unlimited swipes, every day. No more waiting for midnight.', preselect: 'plus' },
  explore: { title: 'See it all', text: 'The full map, search and filters. Every swap in your Kiez.', preselect: 'plus' },
  likes: { title: 'See who liked your stuff', text: 'Know who’s into your things and like them back in one tap.', preselect: 'premium' },
  boost: { title: 'Get seen first', text: 'Boosts put your listing at the top of everyone’s deck for 24 h.', preselect: 'plus' },
  profile: { title: 'Swap more', text: 'More swipes, more stuff, more swaps. Pick what fits.', preselect: 'plus' },
}

/** Upsell-Sheet-Texte (vor der Paywall). */
export const UPSELL_SHEET_COPY: Record<UpsellFrom, { title: string; text: string }> = {
  swipes: { title: 'Out of swipes', text: 'Get unlimited swipes with swap’d+.' },
  explore: { title: 'Unlock Explore', text: 'Search, filters and the full map come with swap’d+.' },
  likes: { title: 'Who liked your stuff?', text: 'See them and like them back with Premium.' },
  boost: { title: 'Get seen first', text: 'swap’d+ comes with 8 boosts every month.' },
  profile: { title: 'Swap more', text: 'Unlimited swipes, full Explore and boosts.' },
}

const eur = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' })
export const formatPrice = (cents: number) => eur.format(cents / 100)

export const PERIOD_SHORT: Record<BillingPeriod, string> = { month: 'mo', year: 'yr' }

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** "18 h left" / "40 min left" */
export function timeLeft(iso: string, now = Date.now()) {
  const min = Math.max(0, Math.round((new Date(iso).getTime() - now) / 60_000))
  if (min >= 60) return `${Math.floor(min / 60)} h left`
  return `${Math.max(1, min)} min left`
}

/** Countdown "5h 12m" bzw. "12m 03s" */
export function countdown(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`
  return `${m}m ${String(s % 60).padStart(2, '0')}s`
}
