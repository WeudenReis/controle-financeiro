'use client'

import { WifiSlash } from '@phosphor-icons/react'
import { useSyncState } from '@/lib/client/use-realtime'
import { cn } from '@/lib/utils'

// Só aparece quando falta internet. Com tudo em dia não há o que avisar (pedido do dono em 15/12).
export function SyncStatus({ onSide = false, className }: { onSide?: boolean; className?: string }) {
  const offline = useSyncState() === 'offline'
  return (
    <span role="status" className={cn('inline-flex items-center gap-2 text-sm', onSide ? 'text-p-side-ink-2' : 'text-p-ink-2', className)}>
      {offline && (
        <>
          <WifiSlash size={16} weight="fill" aria-hidden />
          Sem internet
        </>
      )}
    </span>
  )
}
