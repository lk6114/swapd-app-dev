import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { plusUrl, UPSELL_SHEET_COPY, type UpsellFrom } from '@/lib/plans'
import { cn } from '@/lib/utils'
import { Button } from '../ui/button'
import { Sheet } from '../ui/sheet'

/** Overlay über gesperrten Inhalten (z. B. geblurrte Karte). Darunter ist nichts bedienbar. */
export function LockedOverlay({
  title,
  text,
  cta,
  from,
  className,
}: {
  title: string
  text?: string
  cta: string
  from: UpsellFrom
  className?: string
}) {
  const navigate = useNavigate()
  return (
    <div className={cn('absolute inset-0 z-[1000] flex items-center justify-center bg-surface/30 p-6', className)}>
      <div className="w-full max-w-xs rounded-md border-2 border-ink bg-white p-5 text-center shadow-pop">
        <LockIcon />
        <h2 className="mt-3 text-xl">{title}</h2>
        {text && <p className="mt-1 text-sm text-ink-muted">{text}</p>}
        <Button className="mt-4 w-full" onClick={() => navigate(plusUrl(from))}>
          {cta}
        </Button>
      </div>
    </div>
  )
}

export function LockIcon({ className }: { className?: string }) {
  return (
    <span className={cn('mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ink text-white', className)}>
      <Lock size={22} strokeWidth={2.25} />
    </span>
  )
}

/** Kleiner Upsell vor der Paywall (z. B. Tipp auf gesperrten Filter). */
export function UpsellSheet({
  open,
  onClose,
  from,
  title,
  text,
  children,
}: {
  open: boolean
  onClose: () => void
  from: UpsellFrom
  title?: string
  text?: string
  children?: ReactNode
}) {
  const navigate = useNavigate()
  const copy = UPSELL_SHEET_COPY[from]
  return (
    <Sheet open={open} onClose={onClose} title={title ?? copy.title}>
      <div className="text-center">
        <LockIcon className="mb-3" />
        <p className="text-ink-muted">{text ?? copy.text}</p>
        {children}
        <Button size="lg" className="mt-5 w-full" onClick={() => navigate(plusUrl(from))}>
          See plans
        </Button>
        <Button variant="ghost" className="mt-2 w-full" onClick={onClose}>
          Not now
        </Button>
      </div>
    </Sheet>
  )
}
