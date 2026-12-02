/**
 * Phase 2: Supabase-Adapter. Implementiert denselben DataAdapter-Vertrag wie der Mock.
 * Noch nicht aktiv – siehe src/data/index.ts.
 *
 * Plan:
 * - Tabellen = Struktur von test.json (users, addresses, listings, swipes, matches, chats, messages, reviews)
 * - Joins via select('*, owner:users(*)')
 * - subscribeToMessages -> supabase.channel(...).on('postgres_changes', ...)
 * - Fotos -> Supabase Storage, photo_url = public URL
 *
 * Unten: Stubs für Swipe-, Adress-, Abo- und Boost-Methoden mit dem geplanten SQL.
 */
import type { DataAdapter } from './types'

const todo = (what: string): never => {
  throw new Error(`TODO supabaseAdapter.${what}`)
}

/*
 * -- SQL (Migration) --------------------------------------------------------
 *
 * create extension if not exists cube;
 * create extension if not exists earthdistance;     -- oder PostGIS (geography + ST_DWithin)
 *
 * alter table users add column search_radius_km int not null default 5;
 * alter table users add column last_address_id uuid references addresses(id) on delete set null;
 *
 * create table addresses (
 *   id uuid primary key default gen_random_uuid(),
 *   user_id uuid not null references users(id) on delete cascade,
 *   label text not null, street text not null, postal_code text not null,
 *   district text not null, city text not null,
 *   lat double precision not null, lng double precision not null,
 *   created_at timestamptz not null default now()
 * );
 * -- RLS: nur der Owner darf seine Adressen lesen/schreiben (andere sehen NIE die Adresse)
 * alter table addresses enable row level security;
 * create policy "own addresses" on addresses using (user_id = auth.uid()) with check (user_id = auth.uid());
 *
 * alter table listings add column address_id uuid references addresses(id) on delete set null;
 * -- listings.district/lat/lng bleiben als Snapshot (öffentlich, Pins auf der Karte werden im Client verrauscht)
 *
 * create type swipe_direction as enum ('like', 'pass');
 * create table swipes (
 *   id uuid primary key default gen_random_uuid(),
 *   user_id uuid not null references users(id) on delete cascade,
 *   listing_id uuid not null references listings(id) on delete cascade,
 *   direction swipe_direction not null,
 *   created_at timestamptz not null default now(),
 *   unique (user_id, listing_id)                    -- upsert: pass → like möglich
 * );
 *
 * create table matches (
 *   id uuid primary key default gen_random_uuid(),
 *   user_ids uuid[] not null,                       -- genau 2
 *   listing_ids uuid[] not null,                    -- [mein Like, ihr Like]
 *   chat_id uuid not null references chats(id) on delete cascade,
 *   created_at timestamptz not null default now()
 * );
 * create index on matches using gin (user_ids);
 *
 * -- Bewertungen: eine pro Paar, änderbar. Nur nach gemeinsamem Chat (Check im RPC oder per Policy).
 * alter table reviews add constraint reviews_rating_range check (rating between 1 and 5);
 * alter table reviews add constraint reviews_once unique (reviewer_id, reviewee_id);
 * alter table reviews add constraint reviews_not_self check (reviewer_id <> reviewee_id);
 * -- rating_avg / rating_count werden NICHT gespeichert, sondern berechnet:
 * create view user_ratings as
 *   select reviewee_id as user_id, round(avg(rating)::numeric, 1) as rating_avg, count(*) as rating_count
 *   from reviews group by reviewee_id;
 * -- users mit Rating: select u.*, coalesce(r.rating_avg, 0), coalesce(r.rating_count, 0) from users u left join user_ratings r on r.user_id = u.id
 *
 * -- Meldungen: alle dürfen einfügen, niemand außer dem Team darf lesen
 * create type report_reason as enum ('no_show', 'scam', 'offensive', 'fake_listing', 'other');
 * create table reports (
 *   id uuid primary key default gen_random_uuid(),
 *   reporter_id uuid not null references users(id) on delete cascade,
 *   reported_user_id uuid not null references users(id) on delete cascade,
 *   reason report_reason not null,
 *   details text not null default '',
 *   created_at timestamptz not null default now()
 * );
 * alter table reports enable row level security;
 * create policy "insert own reports" on reports for insert with check (reporter_id = auth.uid());
 * create policy "see own reports" on reports for select using (reporter_id = auth.uid());
 */

export const supabaseSwipeStubs: Pick<
  DataAdapter,
  | 'getSwipeDeck'
  | 'recordSwipe'
  | 'undoLastSwipe'
  | 'getMatches'
  | 'updateSearchRadius'
  | 'getMyAddresses'
  | 'createAddress'
  | 'getUserInteraction'
  | 'submitReview'
  | 'reportUser'
  | 'updateProfile'
> = {
  /*
   * select l.*, earth_distance(ll_to_earth(me.lat, me.lng), ll_to_earth(l.lat, l.lng)) / 1000 as distance_km
   * from listings l, users me
   * where me.id = auth.uid() and l.user_id <> me.id and l.status = 'active' and l.type = 'offer'
   *   and earth_box(ll_to_earth(me.lat, me.lng), :radius_km * 1000) @> ll_to_earth(l.lat, l.lng)
   *   and not exists (select 1 from swipes s where s.user_id = me.id and s.listing_id = l.id
   *                   and (s.direction = 'like' or not :include_passed))
   * order by <passt zu meinem Looking for> desc, distance_km;
   * -> am besten als RPC: supabase.rpc('swipe_deck', { radius_km, include_passed })
   */
  async getSwipeDeck() {
    return todo('getSwipeDeck')
  },

  /*
   * insert into swipes (user_id, listing_id, direction) values (auth.uid(), :listing_id, :direction)
   * on conflict (user_id, listing_id) do update set direction = excluded.direction, created_at = now();
   * Match-Check im selben RPC (oder Trigger): hat der Owner eins meiner aktiven Listings geliked
   * und gibt es noch kein Match zwischen uns → chats + matches anlegen, XP gutschreiben.
   */
  async recordSwipe() {
    return todo('recordSwipe')
  },

  /* delete from swipes where id = (select id from swipes where user_id = auth.uid() order by created_at desc limit 1)
   * + evtl. ausgelöstes Match/Chat löschen (RPC). */
  async undoLastSwipe() {
    return todo('undoLastSwipe')
  },

  /* select *, listings:listings!inner(*) from matches where auth.uid() = any(user_ids) order by created_at desc */
  async getMatches() {
    return todo('getMatches')
  },

  /* update users set search_radius_km = :km where id = auth.uid() returning * */
  async updateSearchRadius() {
    return todo('updateSearchRadius')
  },

  /* select * from addresses where user_id = auth.uid() order by created_at  (RLS erzwingt "nur eigene") */
  async getMyAddresses() {
    return todo('getMyAddresses')
  },

  /* insert into addresses (...) values (...) returning *  – Geocoding passiert vorher im Client (src/lib/geocode.ts) */
  async createAddress() {
    return todo('createAddress')
  },

  /* can_rate: exists(select 1 from chats where auth.uid() = any(participant_ids) and :user_id = any(participant_ids))
   * my_review: select * from reviews where reviewer_id = auth.uid() and reviewee_id = :user_id
   * reported:  exists(select 1 from reports where reporter_id = auth.uid() and reported_user_id = :user_id) */
  async getUserInteraction() {
    return todo('getUserInteraction')
  },

  /* insert into reviews (reviewer_id, reviewee_id, rating, text) values (auth.uid(), ...)
   * on conflict (reviewer_id, reviewee_id) do update set rating = excluded.rating, text = excluded.text, created_at = now()
   * XP nur beim ersten Insert (RPC: xmax = 0 → neu). */
  async submitReview() {
    return todo('submitReview')
  },

  /* Foto: supabase.storage.from('avatars').upload(`${uid}/avatar.jpg`, blob, { upsert: true }) → getPublicUrl
   * update users set name = :name, bio = :bio, avatar_url = :url where id = auth.uid() returning *
   * check constraints: char_length(name) between 2 and 30, char_length(bio) <= 160
   * Erstes-Foto-XP: Tabelle user_rewards (user_id, reward, unique) → insert ... on conflict do nothing */
  async updateProfile() {
    return todo('updateProfile')
  },

  /* insert into reports (reporter_id, reported_user_id, reason, details) values (auth.uid(), ...) returning * */
  async reportUser() {
    return todo('reportUser')
  },
}

/*
 * -- SQL (Migration): Abo-Modelle & Boosts (README 4b) ------------------------
 *
 * Gating (Swipe-Limit, Explore-Teaser, Likes, Boosts) MUSS serverseitig passieren:
 * RLS kann keine Mengen begrenzen → RPCs (security definer) bzw. Edge Functions.
 * Plan-Grenzen (15 Swipes, 6 Teaser, 8 Boosts) als Konstanten in den RPCs – gleiche Werte wie PLANS in types.ts.
 *
 * create type plan_id as enum ('plus', 'premium');
 * create type billing_period as enum ('month', 'year');
 * create type subscription_status as enum ('active', 'cancelled');
 *
 * create table subscriptions (
 *   id uuid primary key default gen_random_uuid(),
 *   user_id uuid not null references users(id) on delete cascade,
 *   plan plan_id not null,
 *   period billing_period not null,
 *   status subscription_status not null default 'active',
 *   started_at timestamptz not null default now(),
 *   renews_at timestamptz not null,
 *   cancelled_at timestamptz
 * );
 * create index on subscriptions (user_id, started_at desc);
 * alter table subscriptions enable row level security;
 * create policy "see own subscription" on subscriptions for select using (user_id = auth.uid());
 * -- insert/update NUR über RPC subscribe / cancel_subscription (später: Webhook vom Zahlungsanbieter)
 *
 * -- Aktueller Plan pro User (öffentlich, für Badges). Verlängerung übernimmt ein Cron-Job (pg_cron)
 * create view user_plans as
 *   select distinct on (user_id) user_id, plan
 *   from subscriptions where renews_at > now()
 *   order by user_id, started_at desc;
 * -- users mit Plan: select u.*, coalesce(p.plan::text, 'free') as plan from users u left join user_plans p on p.user_id = u.id
 *
 * alter table users add column boost_credits int not null default 0 check (boost_credits >= 0);  -- gekaufte Boosts
 *
 * create type boost_source as enum ('plan', 'purchase');
 * create table boosts (
 *   id uuid primary key default gen_random_uuid(),
 *   listing_id uuid not null references listings(id) on delete cascade,
 *   user_id uuid not null references users(id) on delete cascade,
 *   source boost_source not null,
 *   starts_at timestamptz not null default now(),
 *   ends_at timestamptz not null default now() + interval '24 hours'
 * );
 * create index on boosts (listing_id, ends_at);
 * -- max. 1 aktiver Boost pro Inserat: Check im RPC boost_listing (Exclusion-Constraint mit tstzrange ginge auch:
 * -- create extension btree_gist; alter table boosts add exclude using gist (listing_id with =, tstzrange(starts_at, ends_at) with &&);)
 * alter table boosts enable row level security;
 * create policy "boosts are public" on boosts for select using (true);   -- für den "Boosted"-Tag
 *
 * create table purchases (                          -- nur Fake-Log, kein echtes Geld
 *   id uuid primary key default gen_random_uuid(),
 *   user_id uuid not null references users(id) on delete cascade,
 *   product text not null,                          -- 'plus_month', 'premium_year', 'boost_5' …
 *   price_cents int not null,
 *   created_at timestamptz not null default now()
 * );
 * alter table purchases enable row level security;
 * create policy "see own purchases" on purchases for select using (user_id = auth.uid());
 *
 * -- Swipe-Limit: Swipes pro lokalem Kalendertag. Zeitzone kommt vom Client (z. B. 'Europe/Berlin').
 * create table swipe_counts (
 *   user_id uuid not null references users(id) on delete cascade,
 *   day date not null,
 *   used int not null default 0 check (used >= 0),
 *   primary key (user_id, day)
 * );
 * -- record_swipe-RPC: vor dem Insert in swipes
 * --   if plan = 'free' and (select used from swipe_counts where user_id = auth.uid() and day = :today) >= 15
 * --   then raise exception using errcode = 'P0001', message = 'limit_reached';
 * --   insert into swipe_counts values (auth.uid(), :today, 1) on conflict (user_id, day) do update set used = swipe_counts.used + 1;
 * -- undo_last_swipe-RPC: update swipe_counts set used = greatest(used - 1, 0) where user_id = auth.uid() and day = :today;
 */

export const supabasePlanStubs: Pick<
  DataAdapter,
  | 'getSubscription'
  | 'subscribe'
  | 'cancelSubscription'
  | 'getSwipeQuota'
  | 'getExploreListings'
  | 'getReceivedLikes'
  | 'getBoostBalance'
  | 'buyBoosts'
  | 'boostListing'
> = {
  /* select * from subscriptions where user_id = auth.uid() and renews_at > now() order by started_at desc limit 1 */
  async getSubscription() {
    return todo('getSubscription')
  },

  /* RPC subscribe(plan, period) – Demo: Fake-Checkout. Später Edge Function + Webhook des Zahlungsanbieters.
   * update subscriptions set renews_at = now() where user_id = auth.uid() and renews_at > now();  -- Wechsel sofort
   * insert into subscriptions (user_id, plan, period, renews_at) values (auth.uid(), :plan, :period, now() + interval '1 :period') returning *;
   * insert into purchases (user_id, product, price_cents) values (auth.uid(), :plan || '_' || :period, <Preis aus Konstante>) returning *; */
  async subscribe() {
    return todo('subscribe')
  },

  /* update subscriptions set status = 'cancelled', cancelled_at = now()
   * where id = (select id from subscriptions where user_id = auth.uid() and renews_at > now() order by started_at desc limit 1) returning * */
  async cancelSubscription() {
    return todo('cancelSubscription')
  },

  /* RPC swipe_quota(:today, :tz) → { used, limit (null bei plus/premium), resets_at = (:today + 1) at time zone :tz } */
  async getSwipeQuota() {
    return todo('getSwipeQuota')
  },

  /* RPC explore_listings(filter):
   * plan free → Filter ignorieren:
   *   select ... from listings l where l.user_id <> auth.uid() and l.status = 'active'
   *   order by (exists aktiver Boost) desc, distance_km limit 6;  + hidden_count = count(*) - 6, locked = true
   * sonst wie getListings(filter), order by (exists aktiver Boost) desc, created_at desc */
  async getExploreListings() {
    return todo('getExploreListings')
  },

  /* RPC received_likes():
   * select s.user_id, array_agg(s.listing_id), max(s.created_at) from swipes s join listings l on l.id = s.listing_id
   * where l.user_id = auth.uid() and l.status = 'active' and s.direction = 'like'
   *   and not exists (select 1 from matches m where auth.uid() = any(m.user_ids) and s.user_id = any(m.user_ids))
   * group by s.user_id;
   * plan <> 'premium' → nur { locked: true, count } zurückgeben, OHNE user-Daten (security definer, sonst sieht man es im Netzwerk-Tab) */
  async getReceivedLikes() {
    return todo('getReceivedLikes')
  },

  /* plan_left = plus: 8 - count(boosts where user_id = auth.uid() and source = 'plan' and starts_at >= Monatsbeginn ab Abo-Start)
   *             premium: null, free: 0
   * purchased = users.boost_credits */
  async getBoostBalance() {
    return todo('getBoostBalance')
  },

  /* RPC buy_boosts(pack_id): update users set boost_credits = boost_credits + :qty; insert into purchases ... */
  async buyBoosts() {
    return todo('buyBoosts')
  },

  /* RPC boost_listing(listing_id):
   * Owner-Check, status = 'active', kein aktiver Boost (sonst 'boost_active'),
   * Abo-Boost zuerst, sonst boost_credits - 1 (sonst 'no_boosts'),
   * insert into boosts (listing_id, user_id, source) values (...) returning * */
  async boostListing() {
    return todo('boostListing')
  },
}
