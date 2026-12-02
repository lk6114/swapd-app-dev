import { Link } from 'react-router-dom'
import { ChevronRight, Heart } from 'lucide-react'
import type { ReceivedLikes } from '@/data'
import { plusUrl } from '@/lib/plans'
import { Avatar } from '../Avatar'

/** Chats-Tab oben: "Liked your stuff (N)". Premium: echte Avatare → /likes. Sonst neutrale, geblurrte Platzhalter. */
export function LikedYourStuff({ data }: { data: ReceivedLikes }) {
  if (!data.count) return null
  const shown = Math.min(data.count, 4)

  return (
    <Link
      to={data.locked ? plusUrl('likes') : '/likes'}
      className="mb-2 flex items-center gap-3 rounded-md border border-line bg-white p-3 transition-colors hover:border-ink/40"
    >
      <div className="flex shrink-0 -space-x-3">
        {data.locked
          ? Array.from({ length: shown }).map((_, i) => (
              <span key={i} aria-hidden className="h-11 w-11 overflow-hidden rounded-full border-2 border-white bg-pink-tint">
                <span className="block h-full w-full scale-110 bg-ink/20 blur-[3px]" />
              </span>
            ))
          : data.likes.slice(0, shown).map((l) => (
              <Avatar key={l.user.id} user={l.user} className="h-11 w-11 border-2 border-white" />
            ))}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 font-bold">
          <Heart size={16} strokeWidth={2.5} className="fill-pink text-pink" /> Liked your stuff ({data.count})
        </p>
        <p className="truncate text-sm text-ink-muted">
          {data.locked ? 'See who with Premium' : 'Like them back to match'}
        </p>
      </div>
      <ChevronRight size={20} strokeWidth={2} className="shrink-0 text-ink-muted" />
    </Link>
  )
}
