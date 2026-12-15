import { cn } from '@/lib/utils'

// Bloco cinza de carregamento. Só aparece enquanto o primeiro snapshot não chegou.
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-ctl bg-p-surface-2', className)} />
}
