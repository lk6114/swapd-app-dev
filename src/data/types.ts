/**
 * Der "Vertrag" zwischen UI und Daten.
 * Feldnamen = spätere Postgres-Spalten (snake_case), IDs als String, Datum als ISO-String.
 * Optionale verschachtelte Felder (owner, listing, ...) = Joins, wie Supabase sie mit
 * select('*, owner:users(*)') liefert.
 */

export type ListingType = 'offer' | 'search'

export const CATEGORIES = [
  'clothes',
  'books',
  'electronics',
  'home',
  'sports',
  'kids',
  'plants',
  'other',
] as const
export type Category = (typeof CATEGORIES)[number]

export const CONDITIONS = ['new', 'like_new', 'good', 'used'] as const
export type Condition = (typeof CONDITIONS)[number]

/**
 * Tabelle addresses: gespeicherte Abholorte eines Users (z. B. "Dorm", "Campus").
 * Exakte Adresse wird NIE anderen angezeigt (nur Stadtteil + Entfernung) und kommt bei
 * fremden Usern/Inseraten gar nicht erst aus der API (später: RLS "nur Owner" in Supabase).
 */
export interface Address {
  id: string
  user_id: string
  label: string
  street: string
  postal_code: string
  district: string
  city: string
  lat: number
  lng: number
  created_at: string
}

export type NewAddress = Omit<Address, 'id' | 'user_id' | 'created_at'>

export interface User {
  id: string
  name: string
  /** Stadtteil + lat/lng = Profil-Standort (Basis für Entfernungen & Swipe-Radius). */
  district: string
  /** Zuletzt beim Einstellen gewählte Adresse → beim nächsten Mal vorausgewählt. */
  last_address_id: string | null
  /** Swipe-Radius in km (Default 5). */
  search_radius_km: number
  bio: string
  avatar_url: string | null
  xp: number
  swaps_count: number
  /** Berechnet aus reviews (nicht gespeichert; später Postgres-View user_ratings). 0 = noch keine Bewertung. */
  rating_avg: number
  rating_count: number
  lat: number
  lng: number
  created_at: string
  /** Berechnet aus subscriptions (nicht gespeichert) – für Badges am Namen. */
  plan: PlanId
}

export interface Listing {
  id: string
  user_id: string
  type: ListingType
  title: string
  description: string
  category: Category
  condition: Condition
  photo_url: string | null
  /** Abholort. district/lat/lng werden beim Anlegen daraus übernommen (Snapshot). */
  address_id: string | null
  district: string
  lat: number
  lng: number
  status: 'active' | 'swapped'
  created_at: string
  owner?: User
  /** Berechnet (nicht gespeichert): Entfernung zu mir in km – wie später PostGIS sie mitliefert. */
  distance_km?: number
  /** Berechnet: passt zu einem meiner "Looking for"-Inserate. */
  matches_my_search?: boolean
  /** Berechnet aus boosts: Ende des aktiven Boosts (ISO) oder null. */
  boosted_until?: string | null
}

export interface NewListing {
  type: ListingType
  title: string
  description: string
  category: Category
  condition: Condition
  photo_url: string | null
  address_id: string
}

export interface ListingFilter {
  type?: ListingType
  category?: Category
  user_id?: string
  query?: string
  /** Nur Inserate im Umkreis (km) um `near` (Default: mein Standort). */
  radius_km?: number
  near?: { lat: number; lng: number }
}

export type SwipeDirection = 'like' | 'pass'

/** Tabelle swipes: ein Swipe pro (user_id, listing_id). */
export interface Swipe {
  id: string
  user_id: string
  listing_id: string
  direction: SwipeDirection
  created_at: string
}

/** Tabelle matches: zwei User haben gegenseitig Sachen geliked. */
export interface Match {
  id: string
  user_ids: string[]
  /** [Item, das ich geliked habe, mein Item, das die andere Person geliked hat] */
  listing_ids: string[]
  chat_id: string
  created_at: string
  listings?: Listing[]
  other_user?: User
}

export interface SwipeDeckOptions {
  radius_km: number
  /** Bereits gepasste Items erneut zeigen (gelikte nie). */
  include_passed?: boolean
}

export interface RecordSwipeResult {
  match: Match | null
  xp_earned: number
}

/** Tabelle reviews: eine Bewertung pro (reviewer_id, reviewee_id), änderbar. */
export interface Review {
  id: string
  reviewer_id: string
  reviewee_id: string
  /** 1–5 Sterne */
  rating: number
  text: string
  created_at: string
  reviewer?: User
}

export interface NewReview {
  reviewee_id: string
  rating: number
  text: string
}

export interface SubmitReviewResult {
  review: Review
  /** XP nur für die erste Bewertung einer Person, nicht fürs Ändern. */
  xp_earned: number
}

export const REPORT_REASONS = ['no_show', 'scam', 'offensive', 'fake_listing', 'other'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

/** Tabelle reports: nur einfügen, lesen kann später nur das Team (Moderation). */
export interface Report {
  id: string
  reporter_id: string
  reported_user_id: string
  reason: ReportReason
  details: string
  created_at: string
}

export interface NewReport {
  reported_user_id: string
  reason: ReportReason
  details: string
}

export const NAME_MIN = 2
export const NAME_MAX = 30
export const BIO_MAX = 160

/** Profil-Einstellungen. Nur übergebene Felder werden geändert. */
export interface ProfileUpdate {
  /** Anzeigename, 2–30 Zeichen */
  name?: string
  /** max. 160 Zeichen */
  bio?: string
  /** Mock: Data-URL; Supabase: public URL aus Storage-Bucket "avatars". null = Foto entfernen */
  avatar_url?: string | null
}

export interface UpdateProfileResult {
  user: User
  /** +10 XP beim allerersten Profilfoto */
  xp_earned: number
}

/** Was ich mit einer anderen Person machen darf / schon gemacht habe. */
export interface UserInteraction {
  /** Bewerten nur nach gemeinsamem Chat (= Tauschkontakt). */
  can_rate: boolean
  my_review: Review | null
  reported: boolean
}

export interface Chat {
  id: string
  listing_id: string
  participant_ids: string[]
  created_at: string
  listing?: Listing
  other_user?: User
  last_message?: Message | null
}

export interface Message {
  id: string
  chat_id: string
  sender_id: string
  text: string
  created_at: string
}

/** Ergebnis von createListing: das Inserat + verdiente XP (für die Belohnungs-Meldung). */
export interface CreateListingResult {
  listing: Listing
  xp_earned: number
}

// ---- Abo-Modelle & Boosts (README 4b) ----------------------------------------

export type PlanId = 'free' | 'plus' | 'premium'
export type PaidPlanId = Exclude<PlanId, 'free'>
export type BillingPeriod = 'month' | 'year'

export interface Plan {
  id: PlanId
  name: string
  /** Preise in Cent. Free = 0. */
  price_cents: Record<BillingPeriod, number>
  /** null = unbegrenzt */
  swipes_per_day: number | null
  /** Abo-Boosts pro Monat. null = unbegrenzt, 0 = keine */
  boosts_per_period: number | null
  explore_full: boolean
  see_likes: boolean
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    name: 'Free',
    price_cents: { month: 0, year: 0 },
    swipes_per_day: 15,
    boosts_per_period: 0,
    explore_full: false,
    see_likes: false,
  },
  plus: {
    id: 'plus',
    name: 'swap’d+',
    price_cents: { month: 299, year: 2999 },
    swipes_per_day: null,
    boosts_per_period: 8,
    explore_full: true,
    see_likes: false,
  },
  premium: {
    id: 'premium',
    name: 'Premium',
    price_cents: { month: 599, year: 5999 },
    swipes_per_day: null,
    boosts_per_period: null,
    explore_full: true,
    see_likes: true,
  },
}

/** Free sieht in Explore nur so viele Inserate (die nächsten). */
export const EXPLORE_TEASER_COUNT = 6
/** Ein Boost läuft so lange. Max. 1 aktiver Boost pro Inserat. */
export const BOOST_HOURS = 24

export interface BoostPack {
  id: 'boost_1' | 'boost_5'
  qty: number
  price_cents: number
}
export const BOOST_PACKS: BoostPack[] = [
  { id: 'boost_1', qty: 1, price_cents: 99 },
  { id: 'boost_5', qty: 5, price_cents: 299 },
]

/** Tabelle subscriptions. Gekündigt = läuft bis renews_at weiter, danach Free. */
export interface Subscription {
  id: string
  user_id: string
  plan: PaidPlanId
  period: BillingPeriod
  status: 'active' | 'cancelled'
  started_at: string
  /** Nächste Verlängerung bzw. (bei cancelled) Ende */
  renews_at: string
  cancelled_at: string | null
}

/** Tabelle boosts: ein Boost läuft 24 h. */
export interface Boost {
  id: string
  listing_id: string
  user_id: string
  /** plan = aus dem Abo-Kontingent, purchase = gekaufter Boost */
  source: 'plan' | 'purchase'
  starts_at: string
  ends_at: string
}

/** Tabelle purchases: nur Fake-Log (kein echtes Geld). */
export interface Purchase {
  id: string
  user_id: string
  /** z. B. 'plus_month', 'premium_year', 'boost_5' */
  product: string
  price_cents: number
  created_at: string
}

export interface SwipeQuota {
  /** Swipes heute (Like + Pass, Undo gibt einen zurück) */
  used: number
  /** null = unbegrenzt */
  limit: number | null
  /** Nächste lokale Mitternacht (ISO) */
  resets_at: string
}

export interface ExploreResult {
  listings: Listing[]
  /** true = Free-Teaser: nur die nächsten Inserate, Filter ignoriert */
  locked: boolean
  /** Wie viele Inserate der Teaser verschweigt */
  hidden_count: number
}

/** Eine Person, die Sachen von mir geliked hat (noch kein Match). Nur für Premium. */
export interface ReceivedLike {
  user: User
  /** Meine Inserate, die sie geliked hat */
  liked_listings: Listing[]
  /** Ihre aktiven Offering-Inserate (zum "Like back") */
  their_offers: Listing[]
  distance_km: number
  /** Letzter Like */
  created_at: string
}

/** Premium bekommt die Personen, alle anderen nur die Anzahl (ohne User-Daten!). */
export type ReceivedLikes =
  | { locked: false; count: number; likes: ReceivedLike[] }
  | { locked: true; count: number }

export interface BoostBalance {
  /** Abo-Boosts übrig in diesem Monat. null = unbegrenzt (Premium), 0 bei Free */
  plan_left: number | null
  /** Gekaufte Boosts (verfallen nie) */
  purchased: number
}

export type ApiErrorCode = 'limit_reached' | 'boost_active' | 'no_boosts' | 'already_subscribed' | 'not_subscribed'

/** Fehler mit Code, damit die UI gezielt reagieren kann (z. B. "Out of swipes"). */
export class ApiError extends Error {
  code: ApiErrorCode
  constructor(code: ApiErrorCode, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

export const isApiError = (e: unknown, code?: ApiErrorCode): e is ApiError =>
  e instanceof ApiError && (!code || e.code === code)

export interface DataAdapter {
  // Listings
  getListings(filter?: ListingFilter): Promise<Listing[]>
  getListing(id: string): Promise<Listing | null>
  createListing(data: NewListing): Promise<CreateListingResult>

  // Users
  getCurrentUser(): Promise<User | null>
  updateProfile(data: ProfileUpdate): Promise<UpdateProfileResult>
  /** Meine gespeicherten Adressen (nur eigene, nie fremde). */
  getMyAddresses(): Promise<Address[]>
  createAddress(data: NewAddress): Promise<Address>
  getUser(id: string): Promise<User | null>
  getReviews(userId: string): Promise<Review[]>
  getUserInteraction(userId: string): Promise<UserInteraction>
  /** Bewertung anlegen oder ändern (Upsert). Rating wird danach neu berechnet. */
  submitReview(data: NewReview): Promise<SubmitReviewResult>
  reportUser(data: NewReport): Promise<Report>

  // Chats
  getChats(): Promise<Chat[]>
  getChat(id: string): Promise<Chat | null>
  /** Tauschanfrage: öffnet (oder findet) den Chat zu einem Inserat. */
  startChat(listingId: string): Promise<Chat>
  getMessages(chatId: string): Promise<Message[]>
  sendMessage(chatId: string, text: string): Promise<Message>
  /** Live-Updates (Supabase: Realtime). Gibt eine Abmelde-Funktion zurück. */
  subscribeToMessages(chatId: string, onMessage: (msg: Message) => void): () => void

  // Swipe-to-Swap
  /** Fremde, aktive Offering-Inserate im Radius, noch nicht geswiped. Passende zuerst, dann nach Nähe. */
  getSwipeDeck(opts: SwipeDeckOptions): Promise<Listing[]>
  /** Speichert Like/Pass. Bei gegenseitigem Like: Match + Chat werden angelegt.
   *  Wirft ApiError 'limit_reached', wenn das Tageskontingent leer ist. */
  recordSwipe(listingId: string, direction: SwipeDirection): Promise<RecordSwipeResult>
  /** Macht meinen letzten Swipe rückgängig (gibt einen Swipe zurück) und liefert das Inserat (oder null). */
  undoLastSwipe(): Promise<Listing | null>
  getMatches(): Promise<Match[]>
  updateSearchRadius(km: number): Promise<User>

  // Abo & Boosts (Gating passiert hier, nicht nur in der UI)
  getSubscription(): Promise<Subscription | null>
  subscribe(plan: PaidPlanId, period: BillingPeriod): Promise<{ subscription: Subscription; purchase: Purchase }>
  /** Status cancelled, läuft bis renews_at weiter. */
  cancelSubscription(): Promise<Subscription>
  getSwipeQuota(): Promise<SwipeQuota>
  /** Explore. Free: nur die nächsten Inserate, Filter werden ignoriert. Eigene sind nie dabei. */
  getExploreListings(filter?: ListingFilter): Promise<ExploreResult>
  /** Likes anderer auf meine aktiven Inserate (ohne Match). Nur Premium bekommt die Personen. */
  getReceivedLikes(): Promise<ReceivedLikes>
  getBoostBalance(): Promise<BoostBalance>
  buyBoosts(packId: BoostPack['id']): Promise<{ balance: BoostBalance; purchase: Purchase }>
  /** Boostet ein eigenes Inserat für 24 h. Fehler 'boost_active' oder 'no_boosts'. */
  boostListing(listingId: string): Promise<Boost>

  /** Nur Demo/Mock: alle lokalen Änderungen verwerfen. */
  resetDemoData?(): Promise<void>
  /** Nur Demo/Mock: Plan sofort setzen (ohne Checkout). */
  setDemoPlan?(plan: PlanId): Promise<void>
}
