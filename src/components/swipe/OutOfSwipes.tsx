import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Hourglass, Plus } from 'lucide-react'
import { countdown, plusUrl } from '@/lib/plans'
import { Button } from '../ui/button'

/** Free: Tageskontingent leer. Countdown bis Mitternacht (lokal), dann neu laden. */
export function OutOfSwipes({ resetsAt, onReset }: { resetsAt: string; onReset: () => void }) {
  const navigate = useNavigate()
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const done = new Date(resetsAt).getTime() <= now
  useEffect(() => {
    if (done) onReset()
  }, [done, onReset])

  return (
    <div className="flex h-full flex-col items-center justify-center rounded-lg border-2 border-ink bg-white px-6 text-center shadow-pop">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-pink-tint text-pink">
        <Hourglass size={30} strokeWidth={2} />
      </div>
      <h2 className="text-3xl">Out of swipes</h2>
      <p className="mt-1 text-ink-muted">That’s your 15 for today. Fresh ones in</p>
      <p className="mt-2 font-display text-4xl font-extrabold tabular-nums" aria-live="polite">
        {countdown(resetsAt, now)}
      </p>

      <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
        <Button size="lg" onClick={() => navigate(plusUrl('swipes'))}>
          Get unlimited swipes
        </Button>
        <Button variant="outline" onClick={() => navigate('/new')}>
          <Plus size={18} strokeWidth={2.5} /> Post a listing
        </Button>
      </div>
    </div>
  )
}
