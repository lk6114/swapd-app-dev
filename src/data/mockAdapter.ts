/**
 * Mock-Adapter (Phase 1): liest test.json (read-only) und legt Änderungen
 * als Overlay in localStorage ab. Verhält sich nach außen wie ein echtes Backend
 * (async + kleiner Fake-Delay), damit die UI später 1:1 mit Supabase läuft.
 */
import seed from './test.json'
import { distanceKm, type LatLng } from '@/lib/geo'
import type {
  Address,
  BillingPeriod,
  Boost,
  BoostBalance,
  BoostPack,
  Chat,
  CreateListingResult,
  DataAdapter,
  Listing,
  ListingFilter,
  Match,
  Message,
  NewListing,
  PaidPlanId,
  PlanId,
  Purchase,
  ReceivedLike,
  RecordSwipeResult,
  Report,
  Review,
  Subscription,
  Swipe,
  SwipeDeckOptions,
  SwipeDirection,
  SwipeQuota,
  User,
} from './types'
import { ApiError, BIO_MAX, BOOST_HOURS, BOOST_PACKS, EXPLORE_TEASER_COUNT, NAME_MAX, NAME_MIN, PLANS } from './types'

/** Mock-Login: "du bist User 1". */
const CURRENT_USER_ID = '10000000-0000-4000-8000-000000000001'
/** v2 = Stuttgart-Daten. Alte Berlin-Overlays (v1) werden damit ignoriert. */
const STORAGE_KEY = 'swapd:mock:v2'

const XP_PER_LISTING = 10
const XP_PER_PHOTO = 10
const XP_PER_MATCH = 25
const XP_PER_REVIEW = 5
const XP_FIRST_AVATAR = 10

/** Für undoLastSwipe: was der Swipe alles ausgelöst hat. */
interface SwipeLogEntry {
  swipe_id: string
  previous: Swipe | null
  match_id: string | null
  xp: number
}

interface Overlay {
  listings: Listing[]
  chats: Chat[]
  messages: Message[]
  xp_bonus: Record<string, number>
  swipes: Swipe[]
  matches: Match[]
  swipe_log: SwipeLogEntry[]
  user_patch: Record<string, Partial<User>>
  addresses: Address[]
  reviews: Review[]
  reports: Report[]
  /** Einmalige Belohnungen, die schon vergeben wurden (z. B. 'first_avatar') */
  rewards_claimed: string[]
  subscriptions: Subscription[]
  boosts: Boost[]
  purchases: Purchase[]
  /** = users.boost_credits: gekaufte Boosts von User 1 (verfallen nie) */
  boost_credits: number
  /** Swipes pro lokalem Kalendertag ('2026-12-02' → 7). Nur der heutige Tag wird behalten. */
  swipe_counts: Record<string, number>
}

const emptyOverlay = (): Overlay => ({
  listings: [],
  chats: [],
  messages: [],
  xp_bonus: {},
  swipes: [],
  matches: [],
  swipe_log: [],
  user_patch: {},
  addresses: [],
  reviews: [],
  reports: [],
  rewards_claimed: [],
  subscriptions: [],
  boosts: [],
  purchases: [],
  boost_credits: 0,
  swipe_counts: {},
})

function loadOverlay(): Overlay {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? { ...emptyOverlay(), ...JSON.parse(raw) } : emptyOverlay()
  } catch {
    return emptyOverlay()
  }
}

function saveOverlay(o: Overlay) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(o))
  } catch (e) {
    console.warn('[mock] localStorage voll oder blockiert', e)
  }
}

const delay = (ms = 150 + Math.random() * 250) => new Promise((r) => setTimeout(r, ms))

const uuid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
      })

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

// ---- "Tabellen" = Seed + Overlay ------------------------------------------

function users(): User[] {
  const { xp_bonus, user_patch } = loadOverlay()
  const subs = subscriptions()
  // Rating = berechnet aus reviews (wie später eine Postgres-View user_ratings)
  const stats = new Map<string, { sum: number; count: number }>()
  for (const r of reviews()) {
    const s = stats.get(r.reviewee_id) ?? { sum: 0, count: 0 }
    stats.set(r.reviewee_id, { sum: s.sum + r.rating, count: s.count + 1 })
  }
  return (seed.users as User[]).map((u) => {
    const s = stats.get(u.id)
    return {
      ...u,
      ...user_patch[u.id],
      xp: u.xp + (xp_bonus[u.id] ?? 0),
      rating_avg: s ? Math.round((s.sum / s.count) * 10) / 10 : 0,
      rating_count: s?.count ?? 0,
      plan: planFrom(subs, u.id),
    }
  })
}
const listings = (): Listing[] => [...(seed.listings as Listing[]), ...loadOverlay().listings]
const chats = (): Chat[] => [...(seed.chats as Chat[]), ...loadOverlay().chats]
const messages = (): Message[] => [...(seed.messages as Message[]), ...loadOverlay().messages]
/** Eine Bewertung pro (reviewer_id, reviewee_id) – Overlay überschreibt Seed (Upsert). */
function reviews(): Review[] {
  const byKey = new Map<string, Review>()
  for (const r of [...(seed.reviews as Review[]), ...loadOverlay().reviews]) byKey.set(`${r.reviewer_id}|${r.reviewee_id}`, r)
  return [...byKey.values()]
}
const hasChatWith = (userId: string) =>
  chats().some((c) => c.participant_ids.includes(CURRENT_USER_ID) && c.participant_ids.includes(userId))
const addresses = (): Address[] => [...(seed.addresses as Address[]), ...loadOverlay().addresses]
const matches = (): Match[] => [...(seed.matches as Match[]), ...loadOverlay().matches]

/** Ein Swipe pro (user_id, listing_id) – Overlay überschreibt Seed (wie ein Upsert). */
function swipes(): Swipe[] {
  const byKey = new Map<string, Swipe>()
  for (const s of [...(seed.swipes as Swipe[]), ...loadOverlay().swipes]) byKey.set(`${s.user_id}|${s.listing_id}`, s)
  return [...byKey.values()]
}

const findUser = (id: string) => users().find((u) => u.id === id)
const me = () => findUser(CURRENT_USER_ID)!

// ---- Abo & Boosts -----------------------------------------------------------

const nowIso = () => new Date().toISOString()

function addPeriod(iso: string, period: BillingPeriod, n = 1): string {
  const d = new Date(iso)
  if (period === 'month') d.setMonth(d.getMonth() + n)
  else d.setFullYear(d.getFullYear() + n)
  return d.toISOString()
}

/** Aktive Abos verlängern sich automatisch (wie echte Abos). Gekündigte laufen bis renews_at aus. */
function rolled(s: Subscription): Subscription {
  if (s.status !== 'active') return s
  const now = Date.now()
  let renews = s.renews_at
  for (let i = 0; i < 1000 && new Date(renews).getTime() <= now; i++) renews = addPeriod(renews, s.period)
  return renews === s.renews_at ? s : { ...s, renews_at: renews }
}

function subscriptions(): Subscription[] {
  return [...(seed.subscriptions as unknown as Subscription[]), ...loadOverlay().subscriptions].map(rolled)
}

/** Laufendes Abo (aktiv oder gekündigt, aber noch nicht abgelaufen). Neuestes gewinnt. */
function currentSubFrom(subs: Subscription[], userId: string): Subscription | null {
  const now = nowIso()
  return (
    subs
      .filter((s) => s.user_id === userId && s.renews_at > now)
      .sort((a, b) => b.started_at.localeCompare(a.started_at))[0] ?? null
  )
}
const planFrom = (subs: Subscription[], userId: string): PlanId => currentSubFrom(subs, userId)?.plan ?? 'free'
const currentSub = () => currentSubFrom(subscriptions(), CURRENT_USER_ID)
const myPlan = () => PLANS[planFrom(subscriptions(), CURRENT_USER_ID)]

function newSubscription(plan: PaidPlanId, period: BillingPeriod): Subscription {
  const now = nowIso()
  return {
    id: uuid(),
    user_id: CURRENT_USER_ID,
    plan,
    period,
    status: 'active',
    started_at: now,
    renews_at: addPeriod(now, period),
    cancelled_at: null,
  }
}

/** Demo: Seed-Boosts werden immer relativ zu "jetzt" verankert (vor 6 h gestartet), sonst wären sie längst abgelaufen. */
function boosts(): Boost[] {
  const start = new Date()
  start.setMinutes(0, 0, 0)
  start.setHours(start.getHours() - 6)
  const seeded = (seed.boosts as Boost[]).map((b) => ({
    ...b,
    starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + BOOST_HOURS * 3600_000).toISOString(),
  }))
  return [...seeded, ...loadOverlay().boosts]
}

/** listing_id → Ende des aktiven Boosts */
function activeBoosts(): Map<string, string> {
  const now = nowIso()
  const map = new Map<string, string>()
  for (const b of boosts()) {
    if (b.starts_at <= now && b.ends_at > now && (map.get(b.listing_id) ?? '') < b.ends_at) map.set(b.listing_id, b.ends_at)
  }
  return map
}

/** Abo-Boosts gelten pro Monat ab Abo-Start (auch beim Jahresabo: 8 pro Monat). */
function boostPeriodStart(s: Subscription): string {
  const now = nowIso()
  let start = s.started_at
  for (let i = 1; i < 1000; i++) {
    const next = addPeriod(s.started_at, 'month', i)
    if (next > now) break
    start = next
  }
  return start
}

function boostBalance(): BoostBalance {
  const sub = currentSub()
  const perPeriod = PLANS[sub?.plan ?? 'free'].boosts_per_period
  let plan_left: number | null = 0
  if (perPeriod === null) plan_left = null
  else if (sub && perPeriod > 0) {
    const from = boostPeriodStart(sub)
    const used = boosts().filter((b) => b.user_id === CURRENT_USER_ID && b.source === 'plan' && b.starts_at >= from).length
    plan_left = Math.max(0, perPeriod - used)
  }
  return { plan_left, purchased: loadOverlay().boost_credits }
}

const pad2 = (n: number) => String(n).padStart(2, '0')
/** Lokaler Kalendertag, z. B. '2026-12-02' (Reset um Mitternacht lokal). */
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`

function swipeQuota(): SwipeQuota {
  const resets = new Date()
  resets.setHours(24, 0, 0, 0)
  return {
    used: loadOverlay().swipe_counts[dayKey()] ?? 0,
    limit: myPlan().swipes_per_day,
    resets_at: resets.toISOString(),
  }
}

// ---- Datenschutz: fremde Adressen verlassen die "API" nicht ---------------
// (addresses gibt es nur über getMyAddresses; bei fremden Inseraten auch keine address_id)

function publicUser(u: User | undefined): User | undefined {
  if (!u || u.id === CURRENT_USER_ID) return u
  return { ...u, last_address_id: null }
}

function publicListing(l: Listing): Listing {
  return {
    ...l,
    address_id: l.user_id === CURRENT_USER_ID ? l.address_id : null,
    owner: publicUser(findUser(l.user_id)),
  }
}

function withChatDetails(c: Chat): Chat {
  const listing = listings().find((l) => l.id === c.listing_id)
  const otherId = c.participant_ids.find((id) => id !== CURRENT_USER_ID)
  const msgs = messages()
    .filter((m) => m.chat_id === c.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  return {
    ...c,
    listing: listing ? publicListing(listing) : undefined,
    other_user: otherId ? publicUser(findUser(otherId)) : undefined,
    last_message: msgs[msgs.length - 1] ?? null,
  }
}

function withMatchDetails(m: Match): Match {
  const otherId = m.user_ids.find((id) => id !== CURRENT_USER_ID)
  return {
    ...m,
    listings: m.listing_ids
      .map((id) => listings().find((l) => l.id === id))
      .filter((l): l is Listing => !!l)
      .map(publicListing),
    other_user: otherId ? publicUser(findUser(otherId)) : undefined,
  }
}

// ---- Swipe-Deck: "passt zu meinem Looking for" ----------------------------

const STOP_WORDS = new Set(['inch', 'with', 'size', 'pieces', 'bundle', 'and', 'for', 'the'])
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-zäöüß]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))

/** 2 = gleiche Kategorie + Stichwort aus meinem Gesuch im Titel, 1 = nur gleiche Kategorie, 0 = nichts. */
function searchScore(l: Listing, mySearches: Listing[]) {
  const title = new Set(words(l.title))
  const sameCat = mySearches.filter((s) => s.category === l.category)
  if (sameCat.some((s) => words(s.title).some((w) => title.has(w)))) return 2
  return sameCat.length ? 1 : 0
}

const mySearches = () =>
  listings().filter((l) => l.user_id === CURRENT_USER_ID && l.type === 'search' && l.status === 'active')

function toDeckItem(l: Listing, from: LatLng, searches: Listing[], boosted = activeBoosts()): Listing {
  return {
    ...publicListing(l),
    distance_km: distanceKm(from, l),
    matches_my_search: searchScore(l, searches) === 2,
    boosted_until: boosted.get(l.id) ?? null,
  }
}

/** Gemeinsame Abfrage für getListings & Explore (neueste zuerst). */
function queryListings(filter: ListingFilter): Listing[] {
  const q = filter.query?.trim().toLowerCase()
  const from = filter.near ?? me()
  const boosted = activeBoosts()
  return listings()
    .filter((l) => l.status === 'active')
    .filter((l) => !filter.type || l.type === filter.type)
    .filter((l) => !filter.category || l.category === filter.category)
    .filter((l) => !filter.user_id || l.user_id === filter.user_id)
    .filter((l) => !q || `${l.title} ${l.description}`.toLowerCase().includes(q))
    .map((l) => ({ ...publicListing(l), distance_km: distanceKm(from, l), boosted_until: boosted.get(l.id) ?? null }))
    .filter((l) => filter.radius_km === undefined || l.distance_km <= filter.radius_km)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

// ---- Fake-Realtime ----------------------------------------------------------

const listeners = new Map<string, Set<(m: Message) => void>>()
const emit = (m: Message) => listeners.get(m.chat_id)?.forEach((fn) => fn(m))

const AUTO_REPLIES = [
  'Sounds good! 🙌',
  'Deal! When works for you?',
  'Nice, I’m around this weekend.',
  'Perfect, let’s do it!',
  'Can you send a photo?',
]

function newMessage(chatId: string, senderId: string, text: string): Message {
  return { id: uuid(), chat_id: chatId, sender_id: senderId, text, created_at: new Date().toISOString() }
}

function insertMessage(chatId: string, senderId: string, text: string): Message {
  const msg = newMessage(chatId, senderId, text)
  const o = loadOverlay()
  o.messages.push(msg)
  saveOverlay(o)
  return msg
}

// ---- Adapter ----------------------------------------------------------------

export const mockAdapter: DataAdapter = {
  async getListings(filter: ListingFilter = {}) {
    await delay()
    return queryListings(filter).map(clone)
  },

  async getListing(id) {
    await delay()
    const l = listings().find((x) => x.id === id)
    return l ? clone({ ...publicListing(l), distance_km: distanceKm(me(), l), boosted_until: activeBoosts().get(l.id) ?? null }) : null
  },

  async getExploreListings(filter: ListingFilter = {}) {
    await delay()
    const plan = myPlan()
    const boostedFirst = (a: Listing, b: Listing) => Number(!!b.boosted_until) - Number(!!a.boosted_until)
    if (plan.explore_full) {
      const items = queryListings(filter)
        .filter((l) => l.user_id !== CURRENT_USER_ID)
        .sort((a, b) => boostedFirst(a, b) || b.created_at.localeCompare(a.created_at))
      return { listings: items.map(clone), locked: false, hidden_count: 0 }
    }
    // Free-Teaser: die nächsten Inserate um meinen Standort, Filter (auch Radius/Suche) werden ignoriert
    const all = queryListings({})
      .filter((l) => l.user_id !== CURRENT_USER_ID)
      .sort((a, b) => boostedFirst(a, b) || a.distance_km! - b.distance_km!)
    return {
      listings: all.slice(0, EXPLORE_TEASER_COUNT).map(clone),
      locked: true,
      hidden_count: Math.max(0, all.length - EXPLORE_TEASER_COUNT),
    }
  },

  async createListing(data: NewListing): Promise<CreateListingResult> {
    await delay(400)
    const user = me()
    const address = addresses().find((a) => a.id === data.address_id && a.user_id === user.id)
    if (!address) throw new Error('Pick a pickup address first')
    const listing: Listing = {
      ...data,
      id: uuid(),
      user_id: user.id,
      district: address.district,
      lat: address.lat,
      lng: address.lng,
      status: 'active',
      created_at: new Date().toISOString(),
    }
    const xp_earned = XP_PER_LISTING + (data.photo_url ? XP_PER_PHOTO : 0)
    const o = loadOverlay()
    o.listings.push(listing)
    o.user_patch[user.id] = { ...o.user_patch[user.id], last_address_id: address.id }
    o.xp_bonus[user.id] = (o.xp_bonus[user.id] ?? 0) + xp_earned
    saveOverlay(o)
    return { listing: clone(publicListing(listing)), xp_earned }
  },

  async getCurrentUser() {
    await delay(100)
    const u = findUser(CURRENT_USER_ID)
    return u ? clone(u) : null
  },

  async getMyAddresses() {
    await delay(100)
    return addresses()
      .filter((a) => a.user_id === CURRENT_USER_ID)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map(clone)
  },

  async createAddress(data) {
    await delay(200)
    const address: Address = {
      ...data,
      id: uuid(),
      user_id: CURRENT_USER_ID,
      created_at: new Date().toISOString(),
    }
    const o = loadOverlay()
    o.addresses.push(address)
    saveOverlay(o)
    return clone(address)
  },

  async getUser(id) {
    await delay()
    const u = publicUser(findUser(id))
    return u ? clone(u) : null
  },

  async getReviews(userId) {
    await delay()
    return reviews()
      .filter((r) => r.reviewee_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((r) => clone({ ...r, reviewer: publicUser(findUser(r.reviewer_id)) }))
  },

  async getUserInteraction(userId) {
    await delay(100)
    const mine = reviews().find((r) => r.reviewer_id === CURRENT_USER_ID && r.reviewee_id === userId) ?? null
    return clone({
      can_rate: userId !== CURRENT_USER_ID && hasChatWith(userId),
      my_review: mine,
      reported: loadOverlay().reports.some((r) => r.reporter_id === CURRENT_USER_ID && r.reported_user_id === userId),
    })
  },

  async submitReview({ reviewee_id, rating, text }) {
    await delay(250)
    if (reviewee_id === CURRENT_USER_ID) throw new Error('You can’t rate yourself')
    if (!findUser(reviewee_id)) throw new Error('User not found')
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Pick 1 to 5 stars')
    if (!hasChatWith(reviewee_id)) throw new Error('Chat first, then rate')
    const existing = reviews().find((r) => r.reviewer_id === CURRENT_USER_ID && r.reviewee_id === reviewee_id)
    const review: Review = {
      id: existing?.id ?? uuid(),
      reviewer_id: CURRENT_USER_ID,
      reviewee_id,
      rating,
      text: text.trim().slice(0, 300),
      created_at: new Date().toISOString(),
    }
    const xp_earned = existing ? 0 : XP_PER_REVIEW
    const o = loadOverlay()
    o.reviews = o.reviews.filter((r) => !(r.reviewer_id === CURRENT_USER_ID && r.reviewee_id === reviewee_id))
    o.reviews.push(review)
    if (xp_earned) o.xp_bonus[CURRENT_USER_ID] = (o.xp_bonus[CURRENT_USER_ID] ?? 0) + xp_earned
    saveOverlay(o)
    return { review: clone({ ...review, reviewer: findUser(CURRENT_USER_ID) }), xp_earned }
  },

  async reportUser({ reported_user_id, reason, details }) {
    await delay(250)
    if (reported_user_id === CURRENT_USER_ID) throw new Error('You can’t report yourself')
    if (!findUser(reported_user_id)) throw new Error('User not found')
    const report: Report = {
      id: uuid(),
      reporter_id: CURRENT_USER_ID,
      reported_user_id,
      reason,
      details: details.trim().slice(0, 500),
      created_at: new Date().toISOString(),
    }
    const o = loadOverlay()
    o.reports.push(report)
    saveOverlay(o)
    return clone(report)
  },

  async getChats() {
    await delay()
    return chats()
      .filter((c) => c.participant_ids.includes(CURRENT_USER_ID))
      .map(withChatDetails)
      .sort((a, b) =>
        (b.last_message?.created_at ?? b.created_at).localeCompare(
          a.last_message?.created_at ?? a.created_at,
        ),
      )
      .map(clone)
  },

  async getChat(id) {
    await delay()
    const c = chats().find((x) => x.id === id && x.participant_ids.includes(CURRENT_USER_ID))
    return c ? clone(withChatDetails(c)) : null
  },

  async startChat(listingId) {
    await delay()
    const listing = listings().find((l) => l.id === listingId)
    if (!listing) throw new Error('Listing not found')
    if (listing.user_id === CURRENT_USER_ID) throw new Error('That’s your own listing')
    const existing = chats().find(
      (c) => c.listing_id === listingId && c.participant_ids.includes(CURRENT_USER_ID),
    )
    if (existing) return clone(withChatDetails(existing))
    const chat: Chat = {
      id: uuid(),
      listing_id: listingId,
      participant_ids: [CURRENT_USER_ID, listing.user_id],
      created_at: new Date().toISOString(),
    }
    const o = loadOverlay()
    o.chats.push(chat)
    saveOverlay(o)
    return clone(withChatDetails(chat))
  },

  async getMessages(chatId) {
    await delay()
    return messages()
      .filter((m) => m.chat_id === chatId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map(clone)
  },

  async sendMessage(chatId, text) {
    await delay(120)
    const chat = chats().find((c) => c.id === chatId)
    if (!chat) throw new Error('Chat not found')
    const msg = insertMessage(chatId, CURRENT_USER_ID, text)

    // Demo: die andere Person antwortet kurz darauf (ersetzt später echtes Realtime).
    const otherId = chat.participant_ids.find((id) => id !== CURRENT_USER_ID)
    if (otherId) {
      setTimeout(() => {
        const reply = AUTO_REPLIES[Math.floor(Math.random() * AUTO_REPLIES.length)]
        emit(insertMessage(chatId, otherId, reply))
      }, 1500 + Math.random() * 1500)
    }
    return clone(msg)
  },

  subscribeToMessages(chatId, onMessage) {
    if (!listeners.has(chatId)) listeners.set(chatId, new Set())
    listeners.get(chatId)!.add(onMessage)
    return () => listeners.get(chatId)?.delete(onMessage)
  },

  // ---- Swipe-to-Swap --------------------------------------------------------

  async getSwipeDeck({ radius_km, include_passed = false }: SwipeDeckOptions) {
    await delay()
    const user = me()
    const searches = mySearches()
    const mine = new Map(
      swipes()
        .filter((s) => s.user_id === CURRENT_USER_ID)
        .map((s) => [s.listing_id, s.direction]),
    )
    const boosted = activeBoosts()
    // Reihenfolge: geboostet → "On your list" → Nähe
    return listings()
      .filter((l) => l.status === 'active' && l.type === 'offer' && l.user_id !== CURRENT_USER_ID)
      .filter((l) => {
        const dir = mine.get(l.id)
        return dir === undefined || (include_passed && dir === 'pass')
      })
      .map((l) => ({ item: toDeckItem(l, user, searches, boosted), score: searchScore(l, searches) }))
      .filter(({ item }) => item.distance_km! <= radius_km)
      .sort(
        (a, b) =>
          Number(!!b.item.boosted_until) - Number(!!a.item.boosted_until) ||
          b.score - a.score ||
          a.item.distance_km! - b.item.distance_km!,
      )
      .map(({ item }) => clone(item))
  },

  async recordSwipe(listingId: string, direction: SwipeDirection): Promise<RecordSwipeResult> {
    await delay(120)
    const listing = listings().find((l) => l.id === listingId)
    if (!listing) throw new Error('Listing not found')
    if (listing.user_id === CURRENT_USER_ID) throw new Error('That’s your own listing')
    const quota = swipeQuota()
    if (quota.limit !== null && quota.used >= quota.limit) throw new ApiError('limit_reached', 'Out of swipes for today')

    const all = swipes()
    const previous = all.find((s) => s.user_id === CURRENT_USER_ID && s.listing_id === listingId) ?? null
    const swipe: Swipe = {
      id: uuid(),
      user_id: CURRENT_USER_ID,
      listing_id: listingId,
      direction,
      created_at: new Date().toISOString(),
    }

    const o = loadOverlay()
    o.swipes = o.swipes.filter((s) => !(s.user_id === CURRENT_USER_ID && s.listing_id === listingId))
    o.swipes.push(swipe)

    let match: Match | null = null
    let xp_earned = 0

    if (direction === 'like') {
      const otherId = listing.user_id
      const alreadyMatched = matches().some(
        (m) => m.user_ids.includes(CURRENT_USER_ID) && m.user_ids.includes(otherId),
      )
      // Hat die andere Person eins MEINER aktiven Inserate geliked?
      const myIds = new Set(
        listings()
          .filter((l) => l.user_id === CURRENT_USER_ID && l.status === 'active')
          .map((l) => l.id),
      )
      const theirLike = all
        .filter((s) => s.user_id === otherId && s.direction === 'like' && myIds.has(s.listing_id))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]

      if (theirLike && !alreadyMatched) {
        const now = new Date().toISOString()
        const chat: Chat = {
          id: uuid(),
          listing_id: listingId,
          participant_ids: [CURRENT_USER_ID, otherId],
          created_at: now,
        }
        match = {
          id: uuid(),
          user_ids: [CURRENT_USER_ID, otherId],
          listing_ids: [listingId, theirLike.listing_id],
          chat_id: chat.id,
          created_at: now,
        }
        xp_earned = XP_PER_MATCH
        o.chats.push(chat)
        o.messages.push(newMessage(chat.id, otherId, 'Hey, we matched! 👋 Up for a swap?'))
        o.matches.push(match)
        o.xp_bonus[CURRENT_USER_ID] = (o.xp_bonus[CURRENT_USER_ID] ?? 0) + xp_earned
      }
    }

    o.swipe_log.push({ swipe_id: swipe.id, previous, match_id: match?.id ?? null, xp: xp_earned })
    const today = dayKey()
    o.swipe_counts = { [today]: (o.swipe_counts[today] ?? 0) + 1 }
    saveOverlay(o)
    return { match: match ? clone(withMatchDetails(match)) : null, xp_earned }
  },

  async undoLastSwipe() {
    await delay(100)
    const o = loadOverlay()
    const entry = o.swipe_log.pop()
    if (!entry) return null
    const swipe = o.swipes.find((s) => s.id === entry.swipe_id)
    o.swipes = o.swipes.filter((s) => s.id !== entry.swipe_id)
    if (entry.previous) o.swipes.push(entry.previous)
    if (entry.match_id) {
      const m = o.matches.find((x) => x.id === entry.match_id)
      o.matches = o.matches.filter((x) => x.id !== entry.match_id)
      if (m) {
        o.chats = o.chats.filter((c) => c.id !== m.chat_id)
        o.messages = o.messages.filter((msg) => msg.chat_id !== m.chat_id)
      }
      o.xp_bonus[CURRENT_USER_ID] = (o.xp_bonus[CURRENT_USER_ID] ?? 0) - entry.xp
    }
    // Undo gibt einen Swipe zurück
    const today = dayKey()
    if (o.swipe_counts[today]) o.swipe_counts[today] -= 1
    saveOverlay(o)
    const listing = swipe && listings().find((l) => l.id === swipe.listing_id)
    return listing ? clone(toDeckItem(listing, me(), mySearches())) : null
  },

  async getMatches() {
    await delay()
    return matches()
      .filter((m) => m.user_ids.includes(CURRENT_USER_ID))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((m) => clone(withMatchDetails(m)))
  },

  async updateProfile({ name, bio, avatar_url }) {
    await delay(250)
    const patch: Partial<User> = {}
    if (name !== undefined) {
      const n = name.trim().replace(/\s+/g, ' ')
      if (n.length < NAME_MIN || n.length > NAME_MAX) throw new Error(`Name needs ${NAME_MIN}–${NAME_MAX} characters`)
      patch.name = n
    }
    if (bio !== undefined) {
      const b = bio.trim()
      if (b.length > BIO_MAX) throw new Error(`Bio can be ${BIO_MAX} characters max`)
      patch.bio = b
    }
    if (avatar_url !== undefined) {
      if (avatar_url !== null && !/^(data:image\/|https?:\/\/)/.test(avatar_url)) throw new Error('That photo didn’t work')
      patch.avatar_url = avatar_url
    }
    const o = loadOverlay()
    o.user_patch[CURRENT_USER_ID] = { ...o.user_patch[CURRENT_USER_ID], ...patch }
    let xp_earned = 0
    if (patch.avatar_url && !o.rewards_claimed.includes('first_avatar')) {
      xp_earned = XP_FIRST_AVATAR
      o.rewards_claimed.push('first_avatar')
      o.xp_bonus[CURRENT_USER_ID] = (o.xp_bonus[CURRENT_USER_ID] ?? 0) + xp_earned
    }
    saveOverlay(o)
    return { user: clone(me()), xp_earned }
  },

  async updateSearchRadius(km) {
    await delay(100)
    const o = loadOverlay()
    o.user_patch[CURRENT_USER_ID] = { ...o.user_patch[CURRENT_USER_ID], search_radius_km: km }
    saveOverlay(o)
    return clone(me())
  },

  // ---- Abo & Boosts ---------------------------------------------------------

  async getSubscription() {
    await delay(100)
    const s = currentSub()
    return s ? clone(s) : null
  },

  async subscribe(plan, period) {
    await delay(300)
    if (plan !== 'plus' && plan !== 'premium') throw new Error('Unknown plan')
    const cur = currentSub()
    if (cur && cur.status === 'active' && cur.plan === plan && cur.period === period)
      throw new ApiError('already_subscribed', 'You’re already on this plan')
    const subscription = newSubscription(plan, period)
    const purchase: Purchase = {
      id: uuid(),
      user_id: CURRENT_USER_ID,
      product: `${plan}_${period}`,
      price_cents: PLANS[plan].price_cents[period],
      created_at: subscription.started_at,
    }
    const o = loadOverlay()
    // Wechsel gilt sofort: altes Abo wird ersetzt
    o.subscriptions = o.subscriptions.filter((s) => s.user_id !== CURRENT_USER_ID)
    o.subscriptions.push(subscription)
    o.purchases.push(purchase)
    saveOverlay(o)
    return clone({ subscription, purchase })
  },

  async cancelSubscription() {
    await delay(250)
    const cur = currentSub()
    if (!cur) throw new ApiError('not_subscribed', 'You don’t have a plan to cancel')
    if (cur.status === 'cancelled') return clone(cur)
    const cancelled: Subscription = { ...cur, status: 'cancelled', cancelled_at: nowIso() }
    const o = loadOverlay()
    o.subscriptions = [...o.subscriptions.filter((s) => s.id !== cur.id), cancelled]
    saveOverlay(o)
    return clone(cancelled)
  },

  async getSwipeQuota() {
    await delay(80)
    return swipeQuota()
  },

  async getReceivedLikes() {
    await delay()
    const myActive = new Set(
      listings()
        .filter((l) => l.user_id === CURRENT_USER_ID && l.status === 'active')
        .map((l) => l.id),
    )
    const matched = new Set(matches().filter((m) => m.user_ids.includes(CURRENT_USER_ID)).flatMap((m) => m.user_ids))
    const byUser = new Map<string, Swipe[]>()
    for (const s of swipes()) {
      if (s.direction !== 'like' || s.user_id === CURRENT_USER_ID || matched.has(s.user_id) || !myActive.has(s.listing_id)) continue
      byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s])
    }
    // Ohne Premium: nur die Anzahl, keine User-Daten
    if (!myPlan().see_likes) return { locked: true as const, count: byUser.size }

    const user = me()
    const boosted = activeBoosts()
    const all = listings()
    const likes: ReceivedLike[] = [...byUser].flatMap(([uid, ss]) => {
      const other = publicUser(findUser(uid))
      if (!other) return []
      return [
        {
          user: other,
          liked_listings: ss
            .map((s) => all.find((l) => l.id === s.listing_id))
            .filter((l): l is Listing => !!l)
            .map(publicListing),
          their_offers: all
            .filter((l) => l.user_id === uid && l.status === 'active' && l.type === 'offer')
            .map((l) => ({ ...publicListing(l), distance_km: distanceKm(user, l), boosted_until: boosted.get(l.id) ?? null })),
          distance_km: distanceKm(user, other),
          created_at: ss.map((s) => s.created_at).sort().pop()!,
        },
      ]
    })
    likes.sort((a, b) => b.created_at.localeCompare(a.created_at))
    return clone({ locked: false as const, count: likes.length, likes })
  },

  async getBoostBalance() {
    await delay(80)
    return boostBalance()
  },

  async buyBoosts(packId: BoostPack['id']) {
    await delay(300)
    const pack = BOOST_PACKS.find((p) => p.id === packId)
    if (!pack) throw new Error('Unknown boost pack')
    const purchase: Purchase = {
      id: uuid(),
      user_id: CURRENT_USER_ID,
      product: pack.id,
      price_cents: pack.price_cents,
      created_at: nowIso(),
    }
    const o = loadOverlay()
    o.boost_credits += pack.qty
    o.purchases.push(purchase)
    saveOverlay(o)
    return clone({ balance: boostBalance(), purchase })
  },

  async boostListing(listingId) {
    await delay(250)
    const listing = listings().find((l) => l.id === listingId)
    if (!listing || listing.user_id !== CURRENT_USER_ID) throw new Error('You can only boost your own listings')
    if (listing.status !== 'active') throw new Error('Only active listings can be boosted')
    if (activeBoosts().has(listingId)) throw new ApiError('boost_active', 'This one is already boosted')
    // Abo-Boosts zuerst (verfallen am Monatsende), dann gekaufte
    const bal = boostBalance()
    let source: Boost['source']
    if (bal.plan_left === null || bal.plan_left > 0) source = 'plan'
    else if (bal.purchased > 0) source = 'purchase'
    else throw new ApiError('no_boosts', 'No boosts left')
    const now = new Date()
    const boost: Boost = {
      id: uuid(),
      listing_id: listingId,
      user_id: CURRENT_USER_ID,
      source,
      starts_at: now.toISOString(),
      ends_at: new Date(now.getTime() + BOOST_HOURS * 3600_000).toISOString(),
    }
    const o = loadOverlay()
    o.boosts.push(boost)
    if (source === 'purchase') o.boost_credits = Math.max(0, o.boost_credits - 1)
    saveOverlay(o)
    return clone(boost)
  },

  async resetDemoData() {
    localStorage.removeItem(STORAGE_KEY)
  },

  async setDemoPlan(plan) {
    await delay(150)
    const o = loadOverlay()
    o.subscriptions = o.subscriptions.filter((s) => s.user_id !== CURRENT_USER_ID)
    if (plan !== 'free') o.subscriptions.push(newSubscription(plan, 'month'))
    saveOverlay(o)
  },
}

/** Nur für Entwicklung: Demo-Daten zurücksetzen (Browser-Konsole: swapdReset()). */
if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).swapdReset = () => {
    localStorage.removeItem(STORAGE_KEY)
    location.reload()
  }
}
