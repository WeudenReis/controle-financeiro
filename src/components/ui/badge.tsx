import { cn } from '@/lib/utils'

export type BadgeTone = 'neutral' | 'brand' | 'in' | 'out' | 'warn' | 'info'

const TONE: Record<BadgeTone, string> = {
  neutral: 'bg-p-surface-2 text-p-ink border-p-line',
  brand: 'bg-p-brand text-p-brand-ink border-transparent',
  in: 'bg-p-surface text-p-in border-p-in',
  out: 'bg-p-surface text-p-out border-p-out',
  warn: 'bg-p-surface text-p-warn border-p-warn',
  info: 'bg-p-surface text-p-info border-p-info',
}

// Selo: frase curta, sem caixa alta. Servidor ou cliente.
export function Badge({ tone = 'neutral', className, children }: { tone?: BadgeTone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex h-5 items-center whitespace-nowrap rounded-pill border px-2 text-xs font-medium', TONE[tone], className)}>
      {children}
    </span>
  )
}
