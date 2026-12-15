'use client'

import { useSyncState, type SyncState } from '@/lib/client/use-realtime'
import { cn } from '@/lib/utils'

const LABEL: Record<SyncState, string> = {
  online: 'Atualizado agora',
  syncing: 'Atualizando',
  offline: 'Sem internet',
}

const DOT: Record<SyncState, string> = {
  online: 'bg-p-in',
  syncing: 'bg-p-warn',
  offline: 'bg-p-ink-2',
}

const DOT_SIDE: Record<SyncState, string> = {
  online: 'bg-p-side-in',
  syncing: 'bg-p-side-warn',
  offline: 'bg-p-side-ink-2',
}

// Ponto verde (atualizado), âmbar (atualizando) ou cinza (sem internet). `onSide` = sobre o pinho.
export function SyncStatus({ onSide = false, className }: { onSide?: boolean; className?: string }) {
  const state = useSyncState()
  return (
    <span role="status" className={cn('inline-flex items-center gap-2 text-sm', onSide ? 'text-p-side-ink-2' : 'text-p-ink-2', className)}>
      <span aria-hidden className={cn('h-2 w-2 rounded-pill', onSide ? DOT_SIDE[state] : DOT[state])} />
      {LABEL[state]}
    </span>
  )
}
