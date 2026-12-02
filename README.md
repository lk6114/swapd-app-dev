# swap'd – App Dev

> **Swap, don't shop.** SoLoMo-Tausch-App ohne Geld (Uni-Projekt Marketing/UX).
> Diese README ist der **Arbeitskontext für Claude**: Entscheidungen, Architektur, Regeln.
> Vor jeder Session lesen, nach wichtigen Entscheidungen aktualisieren.
> Lars codet nicht selbst → Claude baut, erklärt kurz, auf Deutsch, locker, per Du.

---

## 1. Ziel & Rahmen

- **Funktionierende Web-App** (läuft im Browser), **kein** App Store für jetzt.
- Als **PWA** installierbar (Homescreen-Icon), mobile-first.
- App Store später optional via **Capacitor** (gleicher React-Code). Achtung: Apple lehnt reine Web-Wrapper gern ab → dann native Features (Push, Kamera) nutzen. iOS-Build braucht Mac + Xcode.
- **Nicht** React Native (wäre UI-Rewrite).

## 2. Tech-Stack (entschieden)

| Bereich | Wahl |
|---|---|
| Build | **Vite + React + TypeScript** (kein Next.js, Overkill) |
| Styling | **Tailwind CSS**, CD als Theme-Tokens |
| UI-Bausteine | **shadcn/ui** (an CD angepasst) |
| Icons | **Lucide** (runde Line-Icons, 2 px) |
| Karte | **Leaflet 1.9 + react-leaflet 4** (entschieden 2026-11-26), OSM-Kacheln gedämpft |
| PWA | **vite-plugin-pwa** |
| Daten Phase 1 | **Mock-Adapter**: `test.json` + localStorage |
| Daten Phase 2 | **Supabase Cloud** (Free Plan): Auth, Postgres, Realtime-Chat, Storage |

## 3. Architektur: Daten-Wrapper (Adapter-Pattern) ⭐

**Kernregel: Die UI importiert NIE direkt `test.json` oder Supabase – nur `api` aus `src/data`.**

```
UI (React-Komponenten)
      ↓  api.getListings()
  src/data/index.ts  →  export const api = mockAdapter   // später: supabaseAdapter
      ↓                          ↓
 mockAdapter.ts            supabaseAdapter.ts
 (test.json + localStorage)  (Phase 2)
```

Struktur (umgesetzt):

```
src/data/
  types.ts            # User, Address, Listing, Swipe, Match, Chat, Message, Review, DataAdapter ("Vertrag")
  index.ts            # wählt Adapter (eine Zeile tauschen)
  mockAdapter.ts      # liest test.json, schreibt Änderungen in localStorage (Key swapd:mock:v2)
  supabaseAdapter.ts  # Phase 2: Stubs + geplantes SQL für Swipes, Matches, Adressen
  test.json           # Stuttgart-Demo: 14 User, 15 Adressen, 41 Inserate, Seed-Swipes, 2 Chats, Reviews
```

```ts
export interface DataAdapter {
  getListings(filter?: ListingFilter): Promise<Listing[]>
  getListing(id: string): Promise<Listing | null>
  createListing(data: NewListing): Promise<CreateListingResult>   // { listing, xp_earned }
  getCurrentUser(): Promise<User | null>
  updateProfile({ name?, bio?, avatar_url? }): Promise<{ user, xp_earned }>
  getMyAddresses(): Promise<Address[]>                             // nur eigene
  createAddress(data: NewAddress): Promise<Address>
  getUser(id: string): Promise<User | null>
  getUserInteraction(userId): Promise<{ can_rate, my_review, reported }>
  submitReview({ reviewee_id, rating, text }): Promise<{ review, xp_earned }>
  reportUser({ reported_user_id, reason, details }): Promise<Report>
  getReviews(userId: string): Promise<Review[]>
  getChats(): Promise<Chat[]>
  getChat(id: string): Promise<Chat | null>
  startChat(listingId: string): Promise<Chat>                      // Tauschanfrage
  getMessages(chatId: string): Promise<Message[]>
  sendMessage(chatId: string, text: string): Promise<Message>
  subscribeToMessages(chatId, onMessage): () => void               // später Supabase Realtime
  getSwipeDeck({ radius_km, include_passed? }): Promise<Listing[]>
  recordSwipe(listingId, 'like' | 'pass'): Promise<{ match, xp_earned }>
  undoLastSwipe(): Promise<Listing | null>
  getMatches(): Promise<Match[]>
  updateSearchRadius(km): Promise<User>
  // Abo & Boosts (4b) – Gating passiert hier
  getSubscription() / subscribe(plan, period) / cancelSubscription()
  getSwipeQuota(): Promise<{ used, limit, resets_at }>
  getExploreListings(filter): Promise<{ listings, locked, hidden_count }>
  getReceivedLikes(): Promise<{ locked: false, count, likes } | { locked: true, count }>
  getBoostBalance() / buyBoosts(packId) / boostListing(listingId)
  resetDemoData?(): Promise<void>                                  // nur Mock
  setDemoPlan?(plan): Promise<void>                                // nur Mock
}
```

### Datenmodell (= spätere Postgres-Tabellen)

| Tabelle / Feld | Inhalt |
|---|---|
| `users` | + `search_radius_km` (Default 5), `last_address_id` (zuletzt gewählte Adresse → Vorauswahl beim Einstellen). `district`/`lat`/`lng` = Profil-Standort, Basis für Entfernungen |
| `addresses` | `id, user_id, label ("Dorm", "Uni campus"), street, postal_code, district, city, lat, lng, created_at`. Mehrere pro User. **Nur für den Owner sichtbar** |
| `listings` | + `address_id`. `district`/`lat`/`lng` werden beim Anlegen aus der Adresse übernommen (Snapshot) |
| `swipes` | `id, user_id, listing_id, direction ('like' \| 'pass'), created_at`. Ein Swipe pro User + Listing (Upsert: aus „pass“ kann „like“ werden) |
| `matches` | `id, user_ids[], listing_ids[] ([ihr Item, mein Item]), chat_id, created_at` |
| `reviews` | `id, reviewer_id, reviewee_id, rating (1–5), text, created_at`. Eine Bewertung pro Paar, änderbar (Upsert). Bewerten nur nach gemeinsamem Chat |
| `reports` | `id, reporter_id, reported_user_id, reason ('no_show' \| 'scam' \| 'offensive' \| 'fake_listing' \| 'other'), details, created_at`. Nur einfügen, lesen später nur das Team |
| `users.rating_avg / rating_count` | **berechnet** aus `reviews` (Durchschnitt auf 1 Nachkommastelle, später View `user_ratings`), nicht in test.json gespeichert |
| berechnet | `listing.distance_km`, `listing.matches_my_search` (kommt aus der API, nicht gespeichert; später PostGIS / earthdistance) |

- **Profil bearbeiten** (`/profile/edit`, Button „Edit“ im Profil): Name (2–30 Zeichen), Foto (im Browser auf 400 px verkleinert; Mock: Data-URL, Supabase: Storage-Bucket `avatars`), Bio (max. 160). Erstes Profilfoto = **+10 XP**, nur einmal (Overlay `rewards_claimed`). Grenzen stehen als `NAME_MIN/NAME_MAX/BIO_MAX` in `types.ts`.
- **Bewertungen:** Öffentliches Profil `/users/:id` (aus dem Chat-Header, vom Owner auf der Inserat-Seite, von Bewertungen). „Rate {Name}“ erst nach gemeinsamem Chat, sonst Hinweis. Erste Bewertung einer Person = **+5 XP**, Ändern gibt keine XP. „Report“ ganz unten auf dem Profil, Gemeldete erfahren nichts. Demo: Mika hat Lea und Noah (offene Chats) noch nicht bewertet.
- **Match-Regel:** Ich like ein Item von X **und** X hat eins meiner aktiven Items geliked → Match + Chat (mit Begrüßung von X) + **25 XP**. Pro Personen-Paar nur ein Match. Undo nimmt Match, Chat und XP wieder zurück.
- **Swipe-Deck:** nur fremde, aktive Offering-Inserate im Radius, ohne meine Likes (Passes nur mit `include_passed`). Zuerst Items, die zu meinem „Looking for“ passen (gleiche Kategorie + Stichwort → Badge „On your list“, nur Kategorie → leicht vorgezogen), dann nach Nähe.
- **Datenschutz:** Exakte Adressen verlassen die API nur für den Owner (`getMyAddresses`). Fremde Inserate kommen ohne `address_id`. UI zeigt nur „1.2 km · Vaihingen“. Karten-Pins werden in `src/lib/geo.ts` (`fuzzLocation`) um 60–150 m versetzt und gerundet.
- **Neue Adresse:** Geocoding im Client über OpenStreetMap **Nominatim** (`src/lib/geocode.ts`, kostenlos, ohne Key, nur beim Speichern, max. 1 Anfrage/s). Später evtl. per Supabase Edge Function.
- Demo-Seed: Jonas, Nina (< 5 km), Kai (5–10 km) und Luca (> 10 km) haben schon Sachen von Mika (User 1) geliked → rechts swipen auf deren Items = Match.

- Joins kommen als optionale Felder (`listing.owner`, `chat.other_user`, `chat.last_message`) – genau die Form, die Supabase mit `select('*, owner:users(*)')` liefert.
- Mock-Chat antwortet automatisch nach 1,5–3 s (Demo für Realtime).
- Demo-Daten zurücksetzen: Profil → ganz unten „Reset demo“ (oder Konsole: `swapdReset()`).

**Regeln, damit der Wechsel zu Supabase billig bleibt:**
- Alles **async / Promise**, auch im Mock (gern mit kleinem Fake-Delay) → Ladezustände von Anfang an in der UI.
- `test.json` ist im Browser **read-only** → neue/geänderte Daten im Mock via **localStorage** (Overlay über JSON).
- JSON-Struktur = **spätere DB-Tabellen**: IDs als String (UUID-artig), `snake_case`-Felder wie in Postgres (`created_at`, `user_id`), ISO-Datum.
- Mock-Login = „du bist User 1“. Echter Login + **Echtzeit-Chat** erst mit Supabase → das ist der aufwendigste Teil beim Wechsel.
- Erwarteter Aufwand für den Wechsel: ca. 1–2 Sessions.

## 4. MVP-Scope (erst das, dann Fun-Features)

1. Feed / Karte mit Angeboten in der Nähe (Biete & Suche)
2. Inserat ansehen + **einstellen** (Foto, Titel, Kategorie, Zustand)
3. Tauschanfrage → Chat
4. Profil (Inserate, Bewertungen, XP)

Später (USP): Swipe-to-Swap, Smart Matching, Ringtausch (A→B→C→A), Gamification (Badges, Level, XP, CO₂-Zähler), Mystery-Swap, Kiez-Events.
Volle Projektinfos: `swapd-projektwissen.md` im claude.ai-Projekt „Swap'd Appp“.

## 4b. Abo-Modelle & Boosts (entschieden 2026-12-02, gebaut 2026-12-02) ⭐

Freemium. **Einstellen, Matchen und Chatten bleiben immer gratis.** Bezahlt wird per **Fake-Checkout** („Demo – no real money“). Echte Zahlung gibt es nicht, GitHub Pages ist statisch.

### Pläne

| | Free | **swap'd+** | **swap'd Premium** |
|---|---|---|---|
| Preis Monat / Jahr | 0 € | 2,99 € / 29,99 € | 5,99 € / 59,99 € |
| Swipes | **15 / Tag** | unbegrenzt | unbegrenzt |
| Explore (Liste, Karte, Suche, Filter) | **Teaser:** nur die 6 nächsten Inserate | voll | voll |
| Boosts inklusive | – | **8 / Monat** | **unbegrenzt** |
| See who liked your stuff | nur Anzahl, geblurrt | nur Anzahl, geblurrt | ✓ |
| Badge am Namen | – | swap'd+ (Ink, pinkes „+“) | Premium (Gold, shiny) |
| Ringtausch-Priorität | – | „coming soon“ (nur Text) | „coming soon“ |
| Paywall-Label | – | **„Recommended“** | – |

- **Boosts einzeln** (für alle): 1 Boost = 0,99 €, 5 Boosts = 2,99 €. Gekaufte verfallen nie. Abo-Boosts verfallen am Periodenende und werden **zuerst** verbraucht.
- **Boost-Regel:** Ein Boost läuft **24 h**, max. **1 aktiver Boost pro Inserat** (auch bei Premium), danach sofort neu boostbar. Geboostete Inserate stehen in Swipe-Deck und Explore anderer User **vorne** (innerhalb des Radius) und bekommen einen kleinen „Boosted“-Tag.
- **Swipe-Limit:** zählt Swipe-Aktionen (Like + Pass) pro Kalendertag, Reset um Mitternacht (lokal). **Undo gibt einen Swipe zurück.**
- **Kündigen:** Status `cancelled`, Abo läuft bis `renews_at` weiter. Danach Free. Wechsel zwischen + und Premium sofort.
- Werbefrei ist gestrichen, weil Free keine Werbung hat.

### Touchpoints im Layout (kein eigener Tab)

| Wo | Was |
|---|---|
| **`/plus`** (neu, PlainLayout) | Paywall: 3 Plan-Karten (Free = „Current“, **swap'd+ mit Pill „Recommended“** + pinkem Rahmen, **Premium im Gold-Look**), Vergleichstabelle, Toggle Monthly / Yearly („2 months free“), Pop-Button. Query `?from=swipes\|explore\|likes\|boost\|profile` passt Headline an und wählt vor (`likes` → Premium, sonst +). Footer: „Demo – no real money. Cancel anytime.“ |
| Checkout | `Sheet`: Plan, Zeitraum, Preis, Button „Pay (demo)“ → 1 s Laden → Erfolgs-Overlay (wie `MatchOverlay`). Premium-Overlay mit Gold-Shine |
| **Swipe** | Free: Chip „N left“ im Header, **erst ab ≤ 5 übrig** (Header ist sonst zu voll). Bei 0 statt Deck die Karte **„Out of swipes“** mit Countdown bis Mitternacht, CTA „Get unlimited swipes“ → `/plus?from=swipes`, zweiter Button „Post a listing“ |
| **Explore** (Free) | Tab bleibt in der Nav, mit kleinem Schloss. **Liste:** 6 nächste Inserate, darunter geblurrte Platzhalter-Karten + Karte „Unlock Explore“. **Karte:** geblurrt, nicht bedienbar, Overlay mit CTA. **Suche, Typ-, Kategorie- und Radius-Filter** gesperrt → Tipp öffnet Upsell → `/plus?from=explore` |
| **Chats-Tab** | Ganz oben Reihe **„Liked your stuff (N)“** mit runden Avataren. Premium: echte Avatare → `/likes`. Free und +: **neutrale geblurrte Platzhalter** (keine echten Fotos!) + Anzahl → `/plus?from=likes` |
| **`/likes`** (neu, nur Premium) | Pro Person: Avatar, Name, Rating, Entfernung, „liked your {Item}“, darunter deren aktive Offering-Inserate als Mini-Karten mit „Like back“ → `api.recordSwipe(id, 'like')` → Match-Overlay (+25 XP) wie im Swipe |
| **Profil** | Plan-Karte unter der XP-Karte. Free: Upsell (Ink-Karte, pinkes „+“). Abo: Plan, „renews …“ / „ends …“, Boosts übrig (z. B. „5 / 8“ oder „∞“), Button „Manage“ → `/plus` (Wechseln, Kündigen). Badge neben dem Namen |
| Fremdes Profil `/users/:id` | Badge neben dem Namen |
| **Eigenes Inserat** | Statt „This is your listing“: Pop-Button **„Boost this listing“** + Hinweis „N boosts left“. Aktiv: „Boosted · 18 h left“ (disabled). Ohne Guthaben → **Boost-Sheet**: 1 für 0,99 € / 5 für 2,99 € (Fake-Kauf) oder „Get 8 boosts every month with swap'd+“ |
| Eigene Inserate im Profil | kleines Raketen-Icon bei aktivem Boost |
| Demo-Hilfe | Neben „Reset demo“: Umschalter **Free / + / Premium** (setzt Abo sofort, nur Mock) |

### Daten (Adapter-Pattern bleibt!)

- **Gating gehört in den Adapter**, nicht nur in die UI. Die UI liest nur Plan und Flags. Später in Supabase per RPC / Edge Function erzwingen (RLS kann keine Mengen begrenzen).
- `types.ts`: `PLANS` (id `free|plus|premium`, Preise in **Cent**, `swipes_per_day` (`null` = unbegrenzt), `boosts_per_period` (`null` = unbegrenzt), `explore_full`, `see_likes`), `BOOST_PACKS` (`{ id, qty, price_cents }`), Typen `Subscription`, `Boost`, `Purchase`, `SwipeQuota`, `ReceivedLike`, `BoostBalance`.
- Neue Tabellen: `subscriptions` (id, user_id, plan `plus|premium`, period `month|year`, status `active|cancelled`, started_at, renews_at, cancelled_at), `boosts` (id, listing_id, user_id, source `plan|purchase`, starts_at, ends_at), `purchases` (id, user_id, product, price_cents, created_at, nur Fake-Log). `users.boost_credits` = gekaufte Boosts. `User.plan` (`free|plus|premium`) kommt als berechnetes Feld mit (für Badges).
- Neue Adapter-Methoden:
  - `getSubscription()` → `Subscription | null`
  - `subscribe(plan, period)` → `{ subscription, purchase }`
  - `cancelSubscription()` → `Subscription`
  - `getSwipeQuota()` → `{ used, limit: number | null, resets_at }`
  - `getExploreListings(filter)` → `{ listings, locked: boolean, hidden_count }`. Free: 6 nächste, Filter ignoriert. `getListings` bleibt für Profil & Co. unverändert
  - `getReceivedLikes()` → Premium: `ReceivedLike[]` (user, liked_listings, their_offers, created_at). Sonst nur `{ count }`, **ohne User-Daten**
  - `getBoostBalance()` → `{ plan_left: number | null, purchased }`
  - `buyBoosts(packId)` → `{ balance, purchase }`
  - `boostListing(listingId)` → `Boost` (Fehler, wenn schon aktiv oder kein Guthaben)
  - `setDemoPlan?(plan)` (nur Mock)
- `recordSwipe` wirft bei leerem Kontingent einen Fehler mit `code: 'limit_reached'`. `undoLastSwipe` gibt einen Swipe zurück. `getSwipeDeck` sortiert aktive Boosts nach vorn (vor „On your list“).
- Received Likes = Likes anderer auf meine aktiven Inserate, mit denen ich noch kein Match habe. Demo: Jonas, Nina, Kai, Luca → 4 Likes.
- Seed: Mika (User 1) startet **Free**. Ein paar andere User bekommen Pläne für die Badges (z. B. Lea Premium, Jonas +). Ein Demo-Inserat von jemand anderem ist geboostet.
- Mock: alles im localStorage-Overlay, „Reset demo“ setzt alles zurück. Swipe-Zähler pro Datum.

### Bau-Reihenfolge (je Phase Typecheck + Build grün, dann Commit)

1. Daten: Typen, `PLANS`, Mock-Adapter, Seed, Supabase-Stubs + geplantes SQL
2. CD-Bausteine: Premium-Tokens, `foil`/`shine`-Utilities, `PlanBadge`, `LockedOverlay` / Upsell-Sheet
3. `/plus` + Checkout + Erfolgs-Overlay
4. Profil: Plan-Karte, Badges (Profil + `/users/:id`), Manage/Kündigen, Demo-Umschalter
5. Swipe-Limit: Chip + „Out of swipes“
6. Explore-Teaser (Liste + Karte + gesperrte Filter)
7. Likes: Reihe im Chats-Tab + `/likes` mit „Like back“
8. Boosts: Button auf eigenem Inserat, Boost-Sheet, Sortierung, „Boosted“-Tag, Icon im Profil
9. README-Log, finaler Build, alle Flows im Browser durchklicken

## 5. Corporate Design (verbindlich)

Gamified, frisch, selbstbewusst. Knallig aber kontrolliert, **nicht girly**.
**60/30/10**: 60 % Surface, 30 % Ink + Tints, 10 % volle Farbe.

| Token | Hex | Rolle |
|---|---|---|
| `pink` | `#D13A6B` (dark: `#F06A95`) | Aktion & Marke, Schrift darauf **weiß** |
| `green` | `#2FB37A` (dark: `#45CF92`) | Match & Erfolg, Schrift darauf **immer Ink** |
| `gold` | `#FFC83D` | **nur** Belohnungen/XP |
| `ink` | `#1C1A2B` | Text |
| `ink-muted` | `#5E5B70` | Sekundärtext |
| `pink-tint` | `#FCE4EC` | ruhige Pink-Flächen |
| `green-tint` | `#DDF5EA` | Match-Hinweise, XP-Spur |
| `surface` | `#FAFAF7` | App-Hintergrund |

- **Verboten:** Pink + Grün als große Vollflächen nebeneinander · weiße Schrift auf Grün · Neon · Verläufe · Pastell-Rosa als Hauptfarbe.
- **Ausnahme swap'd Premium (bewusster CD-Bruch, entschieden 2026-12-02):** Premium darf als einziges Element **Verlauf + Glanz** haben. Eigener Gold-Ton, bewusst **anders als XP Gold** (`#FFC83D` bleibt nur für Belohnungen):
  - Tokens: `premium` `#C9A24A` (Antik-Gold) · `premium-light` `#F2DC9B` · `premium-dark` `#8C6A1E`
  - `foil` = `linear-gradient(135deg, #8C6A1E 0%, #F2DC9B 45%, #C9A24A 60%, #8C6A1E 100%)`, Schrift darauf **Ink**
  - `shine` = diagonaler Lichtstreifen (weiß, max. 35 % Deckkraft), läuft alle ~4 s einmal drüber. Bei `prefers-reduced-motion` aus
  - Premium-Flächen = **Ink-Hintergrund mit Gold-Schrift / Gold-Rahmen** (Kontrast `#C9A24A` auf Ink ≈ 7:1)
  - **Nur hier:** Premium-Karte auf `/plus`, Premium-CTA, Premium-Badge, Premium-Erfolgs-Overlay, Plan-Karte im Profil bei Premium. Sonst nirgends
- **swap'd+-Look:** Ink + pinkes „+“ (wie Logo-Apostroph), Pill „Recommended“ = Pink mit weißer Schrift. Boost-Icon = **Rakete** (Lucide `Rocket`), ⚡ bleibt XP.
- **Typo:** Bricolage Grotesque (Headlines, Zahlen, XP, Logo) · DM Sans (Text & UI) – Google Fonts.
- **Pop-Button:** harter Schatten `0 4px 0 #1C1A2B`, beim Drücken einsinken (`translateY(4px)`, Schatten 0).
- **Radien:** 8 / 16 / 24 / Pill. Badges = Pills. XP-Balken grün auf Green Tint.
- **Logo:** `swap'd` klein, Bricolage ExtraBold, Ink, **Apostroph pink**. App-Icon: „s'“ weiß/pink auf Ink. SVGs im claude.ai-Projekt (`swapd-logo.svg`, `swapd-logo-weiss.svg`).
- **Tonalität / Sprache:** App komplett auf **Englisch** (UI-Texte, Fake-Daten, Feature-Namen). Kurz, locker, direkt. Belohnen statt belehren („+20 XP for your first photo“). Claim: „Swap, don't shop.“

## 6. Hosting

- **GitHub Pages:** https://lk6114.github.io/swapd-app-dev/ (Repo `lk6114/swapd-app-dev`).
- Deploy automatisch bei Push auf `main` via [.github/workflows/deploy.yml](.github/workflows/deploy.yml): `npm ci` → `npm run build` → `dist/index.html` als `404.html` kopieren (SPA-Fallback für Deep-Links) → `upload-pages-artifact` + `deploy-pages`.
- App läuft unter Unterpfad → `base: '/swapd-app-dev/'` in `vite.config.ts`, Router mit `basename={import.meta.env.BASE_URL}`, PWA `start_url`/`scope` = `./`.
- **Regel:** Dateien aus `public/` nie mit festem `/` verlinken. Im Code `asset('datei.png')` aus `src/lib/asset.ts`, in `index.html` `%BASE_URL%datei.png`.
- Wird das Repo umbenannt → `base` in `vite.config.ts` anpassen.
- App bleibt **rein statisch** (`npm run build` → `dist/`), **keine Server-Features**. Backend später = Supabase Cloud.

## 6b. Entwickeln & Starten

```bash
npm install        # einmalig
npm run dev        # Dev-Server → http://localhost:5173 (auch im WLAN fürs Handy, URL steht im Terminal)
npm run build      # statischer Build nach dist/ (inkl. PWA/Service Worker)
npm run preview    # Build lokal ansehen
```

Code-Aufbau:

```
src/
  data/          # siehe Abschnitt 3 – einziger Datenzugang
  components/    # App-Bausteine (BottomNav, ListingCard, XpBar, Toast, …)
  components/ui/ # shadcn-artige Basis (Button, Badge, Card, Input, Chip, Skeleton) im CD
  components/swipe/ # SwipeDeck (Drag per Pointer Events), SwipeCard, MatchOverlay, DeckEmpty
  components/map/   # ListingMap (Leaflet, per React.lazy nachgeladen)
  components/plans/ # Abo & Boosts: PlanBadge/PlusMark, LockedOverlay/UpsellSheet, CheckoutSheet, PlanSuccessOverlay, ProfilePlanCard, LikedYourStuff, BoostBar/BoostSheet
  screens/       # Swipe, Explore (Map | List), Listing, NewListing, Chats, Chat, Profile, EditProfile, User (fremdes Profil), Plus (Paywall), Likes (Premium)
  hooks/         # useAsync (Lade-/Fehlerzustand), useReducedMotion
  lib/           # format, geo (Haversine, Pin-Verrauschung, Radius-Stufen), geocode (Nominatim), Level/XP, Foto, plans (Preise, Paywall-Texte, Countdown)
```

- CD-Farben/Radien/Schriften stehen in `tailwind.config.js`. Die Tailwind-Standardfarben sind **bewusst entfernt** → nur CD-Farben nutzbar. Pop-Effekt = Klasse `pop`.
- Routing: React Router 6. Bottom-Nav: **Swipe** (`/`) · **Explore** (`/explore`, `?view=map` für die Karte, `/map` leitet dorthin um) · (+) · Chats · Profile. Ohne Nav: `/plus?from=…` (Paywall), `/likes` (nur Premium).
- Explore-Filter (Typ, Kategorie, Suche, Radius) stehen in der URL (`type`, `cat`, `q`, `r`) und gelten für Karte **und** Liste.
- Swipe: keine Animations-Lib, nur Pointer Events + CSS. Pfeiltasten ←/→, Backspace = Undo. `prefers-reduced-motion` → Überblenden statt Fliegen.
- Karte: Marker sind `L.divIcon` mit CSS (`index.css`), **keine Marker-PNGs** → kein Ärger mit dem GitHub-Pages-Unterpfad. Pins: Offering = Pink, Looking for = Ink-Outline, gematcht = Grün. Überlappende Pins (je nach Zoom, < 30 px Abstand) werden zu einem **Sammel-Pin mit Anzahl** zusammengefasst, Klick → Liste aller Inserate darin (eigene Gruppierung in `ListingMap.tsx`, kein Plugin). Typ-Filter: Karte startet mit **Offering**, Liste mit **All**. Kacheln = OSM-Standard, per CSS-Filter entsättigt (CARTO Positron braucht inzwischen einen API-Key). Für echten Betrieb mit viel Traffic: Kachel-Anbieter mit Key (z. B. MapTiler), OSM-Kachelregeln beachten.
- **Node-Version:** Lars' Rechner hat Node 16 → deshalb Vite 4, Tailwind 3, `workbox-build` per `overrides` auf 7.0.0 gepinnt, shadcn-Komponenten von Hand statt CLI. Nach Update auf Node LTS (22/24) können Vite & Co. hochgezogen werden.

## 7. Tools & Plugins

- Lars hat in Claude installiert: **Supabase**, **Design**, **UI Design Review**, **frontend-design**.
- Bevorzugt mit **Claude Code** (Terminal / VS Code) im Ordner arbeiten.
- Lokal nötig: Node.js LTS, Git (+ GitHub für Team & Deploy).

## 8. Status / Log

- **2026-11-25:** Stack, Adapter-Architektur, Hosting entschieden. README angelegt. Nächster Schritt: Grundgerüst (Vite + React + TS + Tailwind, CD-Theme, Navigation, Screens Feed/Inserat/Profil, `src/data` mit Mock-Adapter + `test.json`).
- **2026-11-25:** Grundgerüst gebaut: Vite 4 + React 18 + TS + Tailwind 3 (CD-Theme), PWA (vite-plugin-pwa, Platzhalter-Icon „s'“), Mock-Adapter mit localStorage-Overlay. Screens: Feed (Offering/Looking for, Suche, Kategorien), Inserat-Detail mit „Request swap“ → Chat, Inserat einstellen (Foto + XP-Belohnung), Chats + Chat (Fake-Realtime), Profil (Level/XP, Listings, Reviews). Map-Tab = Platzhalter. Interface um `getUser`, `getReviews`, `getChat`, `startChat`, `subscribeToMessages` erweitert. Build + Typecheck grün.
  Nächste Schritte: Node auf LTS updaten · echte Logo-SVGs nach `public/` · Map-Lib entscheiden · Badges im Profil echt machen (aktuell Platzhalter) · Git-Repo anlegen.
- **2026-11-25:** Hosting entschieden: **GitHub Pages** mit Actions-Deploy (siehe Abschnitt 6). Base-Pfad `/swapd-app-dev/`, 404.html-Fallback, `asset()`-Helper für public-Dateien. Einmalig im Repo nötig: Settings → Pages → Source = „GitHub Actions“.
- **2026-11-26:** **Swipe-to-Swap** ist jetzt die Startseite (Drag mit Rotation + „Want it“/„Nope“-Stamps, Pop-Buttons, Undo, Pfeiltasten, Match-Overlay mit +25 XP und Auto-Chat, Empty State mit Radius-Erweiterung „+N“ und „See passed again“). Feed + Karte zusammen unter **Explore** (Map | List, gemeinsame Filter inkl. Radius). Karte entschieden: **Leaflet** (eigene CD-Pins, Radius-Kreis, Pin → Vorschau → Detail, „Use my location“ mit Fallback). Demo-Daten komplett nach **Stuttgart** (User 1 Mika in Vaihingen am Campus, Radius-Stufen < 5 / 5–10 / 10–30 km). Neu: Tabellen `swipes`, `matches`, `addresses`; `users.search_radius_km`, `users.last_address_id`. **Gespeicherte Adressen:** beim Einstellen Adresse wählen oder neu anlegen (Geocoding via Nominatim), zuletzt gewählte ist vorausgewählt. „Reset demo“ im Profil. Sprache bleibt durchgehend Englisch (auch Fake-Daten).
- **2026-11-26:** Karte: Sammel-Pins mit Zahl für überlappende Inserate, Klick zeigt alle als Liste. Karte filtert standardmäßig auf „Offering“.
- **2026-11-26:** User-Rating funktional: `rating_avg`/`rating_count` werden aus `reviews` berechnet (41 Testbewertungen in test.json, z. B. Lea 5.0, Kai 3.5, Ben 2.0). Neues öffentliches Profil `/users/:id` mit „Rate“ (Sterne + Text, +5 XP) und „Report“ (Grund + Details, neue Tabelle `reports`). Chat-Header und Owner-Karte führen zum Profil.
- **2026-11-26:** Profil-Einstellungen: Name, Profilfoto (+10 XP beim ersten Mal) und Bio änderbar über „Edit“ im Profil.
  Nächste Schritte: echte Fotos für Demo-Inserate · Matches-Liste (z. B. im Chats-Tab) · Adressen im Profil verwalten (umbenennen/löschen) · Kachel-Anbieter mit Key vor echtem Launch.

- **2026-12-02:** Abo-Modelle entschieden (Abschnitt 4b): Free (15 Swipes/Tag, Explore-Teaser) · swap'd+ 2,99 € (Recommended, ∞ Swipes, volles Explore, 8 Boosts/Monat) · swap'd Premium 5,99 € (zusätzlich ∞ Boosts + „See who liked your stuff“, Gold-Look als CD-Ausnahme). Boosts einzeln 0,99 € / 5 für 2,99 €. Fake-Checkout. Noch nicht gebaut.

- **2026-12-02:** **Abo-System gebaut** (Abschnitt 4b, 8 Phasen = 8 Commits): Pläne + Gating im Mock-Adapter (Swipe-Limit, Explore-Teaser, Likes, Boosts) inkl. Supabase-Stubs + geplantem SQL (`subscriptions`, `boosts`, `purchases`, `swipe_counts`, View `user_plans`). Paywall `/plus` mit Fake-Checkout + Erfolgs-Overlay, Plan-Karte + Badges im Profil, Demo-Umschalter Free / + / Premium, „Out of swipes“ mit Countdown, Explore-Teaser (6 nächste, Karte geblurrt, Filter → Upsell), „Liked your stuff“ im Chats-Tab + `/likes` mit „Like back“, Boosts (Button + Sheet auf eigenem Inserat, „Boosted“-Tag, Sortierung nach vorn, Rakete im Profil). Alle 7 Flows im Browser durchgeklickt.
  Selbst entschieden (README war offen): Abo-Boosts zählen **pro Monat ab Abo-Start, auch beim Jahresabo** (8/Monat) · Planwechsel ersetzt das Abo sofort, der Boost-Monat startet neu · aktive Abos verlängern sich im Mock automatisch, gekündigte laufen aus · Seed-Boost (Sophies Schreibtisch) wird im Mock immer relativ zu „jetzt“ verankert (sonst wäre er abgelaufen) · „Liked your stuff (N)“ zählt **Personen**, nicht Likes · Free-Teaser zeigt alle Typen (Offering + Looking for), geboostete zuerst, dann nach Nähe · Explore liefert eigene Inserate nie mit · Boosten geht für jedes aktive eigene Inserat. Zusätzliche Felder: `Listing.boosted_until` (berechnet), `ReceivedLike.distance_km`, Fehlerklasse `ApiError` mit `code`. Neue Farbe `premium` (+ `light`/`dark`) und Utilities `foil`/`shine` + Button-Variante `premium` – nur für Premium-Elemente.
  Nächste Schritte: echte Zahlung erst mit Backend (Stripe o. ä. per Supabase Edge Function + Webhook) · Ringtausch-Priorität bauen, sobald es Ringtausch gibt.

## 9. Offene Fragen

- Wer im Team arbeitet mit am Code / GitHub-Repo?
