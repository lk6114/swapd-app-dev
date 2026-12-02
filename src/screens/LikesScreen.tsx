import { useCallback, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Heart, MapPin } from 'lucide-react'
import { api, type Listing, type Match, type ReceivedLike } from '@/data'
import { useAsync } from '@/hooks/useAsync'
import { formatDistance } from '@/lib/format'
import { plusUrl } from '@/lib/plans'
import { ScreenHeader } from '@/components/ScreenHeader'
import { Avatar } from '@/components/Avatar'
import { Stars } from '@/components/Stars'
import { ListingPhoto } from '@/components/ListingPhoto'
import { EmptyState } from '@/components/EmptyState'
import { MatchOverlay } from '@/components/swipe/MatchOverlay'
import { useCurrentUser } from '@/components/CurrentUser'
import { useToast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

/** /likes – nur Premium: wer hat meine Sachen geliked? "Like back" = Swipe-Like → Match. */
export function LikesScreen() {
  const navigate = useNavigate()
  const toast = useToast()
  const { me, refresh } = useCurrentUser()
  const { data, loading, reload } = useAsync(() => api.getReceivedLikes(), [me?.plan])
  const [busy, setBusy] = useState<string | null>(null)
  const [match, setMatch] = useState<{ match: Match; xp: number } | null>(null)

  const closeMatch = useCallback(() => {
    setMatch(null)
    reload()
  }, [reload])

  if ((me && me.plan !== 'premium') || data?.locked) return <Navigate to={plusUrl('likes')} replace />

  async function likeBack(listing: Listing) {
    setBusy(listing.id)
    try {
      const res = await api.recordSwipe(listing.id, 'like')
      if (res.match) {
        setMatch({ match: res.match, xp: res.xp_earned })
        toast(`+${res.xp_earned} XP – it’s a match!`, 'reward')
        refresh()
      } else {
        toast('Liked!')
        reload()
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t like that one')
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <ScreenHeader back title="Liked your stuff" />
      <main className="space-y-4 px-4 pb-8">
        {loading && !data ? (
          [0, 1].map((i) => <Skeleton key={i} className="h-56 w-full rounded-md" />)
        ) : !data || data.locked || !data.likes.length ? (
          <EmptyState
            icon={<Heart size={28} />}
            title="No new likes right now"
            text="Post something cool and they’ll come."
            action={<Button onClick={() => navigate('/new')}>Post a listing</Button>}
          />
        ) : (
          data.likes.map((like) => <LikeCard key={like.user.id} like={like} busy={busy} onLikeBack={likeBack} />)
        )}
      </main>

      {match && (
        <MatchOverlay
          match={match.match}
          xp={match.xp}
          onChat={() => navigate(`/chats/${match.match.chat_id}`)}
          onClose={closeMatch}
        />
      )}
    </>
  )
}

function LikeCard({
  like,
  busy,
  onLikeBack,
}: {
  like: ReceivedLike
  busy: string | null
  onLikeBack: (l: Listing) => void
}) {
  const { user } = like
  const liked = like.liked_listings.map((l) => l.title.toLowerCase()).join(' & ')
  return (
    <Card className="overflow-hidden">
      <Link to={`/users/${user.id}`} className="flex items-center gap-3 p-4 pb-3">
        <Avatar user={user} />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{user.name}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-ink-muted">
            {user.rating_count > 0 ? (
              <>
                <Stars value={user.rating_avg} size={12} /> {user.rating_avg.toFixed(1)}
              </>
            ) : (
              'No ratings yet'
            )}
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <MapPin size={12} strokeWidth={2} /> {formatDistance(like.distance_km)} · {user.district}
            </span>
          </p>
        </div>
      </Link>
      <p className="px-4 text-sm">
        <Heart size={14} strokeWidth={2.5} className="mr-1 inline fill-pink text-pink" />
        liked your <b>{liked}</b>
      </p>

      {like.their_offers.length ? (
        <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto px-4 pb-4">
          {like.their_offers.map((l) => (
            <div key={l.id} className="w-36 shrink-0 overflow-hidden rounded-sm border border-line">
              <Link to={`/listing/${l.id}`}>
                <ListingPhoto listing={l} className="h-24 w-full" iconSize={32} />
                <p className="line-clamp-2 h-10 px-2 pt-1.5 text-xs font-bold leading-snug">{l.title}</p>
              </Link>
              <div className="p-2 pt-1">
                <Button size="sm" className="h-8 w-full px-2 text-xs" disabled={!!busy} onClick={() => onLikeBack(l)}>
                  <Heart size={14} strokeWidth={2.5} /> {busy === l.id ? 'Liking…' : 'Like back'}
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="px-4 pb-4 pt-2 text-sm text-ink-muted">Nothing on offer from {user.name} right now.</p>
      )}
    </Card>
  )
}
