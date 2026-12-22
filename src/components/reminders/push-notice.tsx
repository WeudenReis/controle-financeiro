'use client'

import { useState } from 'react'
import { BellSlash } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { enablePush, isIphone, usePush, type PushState } from '@/lib/client/push'
import { cn } from '@/lib/utils'

export const WHY: Partial<Record<PushState, () => string>> = {
  install: () => 'No iPhone, a notificação só chega no app instalado: abra o Poupi pelo ícone da Tela de Início.',
  blocked: () => (isIphone() ? 'Notificações bloqueadas. Libere em Ajustes do iPhone, Notificações, Poupi.' : 'Notificações bloqueadas. Clique no ícone ao lado do endereço do site e permita Notificações.'),
  unsupported: () => 'Este navegador não recebe notificações.',
}

export function useTurnOn() {
  const [busy, setBusy] = useState(false)
  const turnOn = async () => {
    setBusy(true)
    try {
      const now = await enablePush()
      if (now === 'on') toast.success('Notificações ligadas neste aparelho')
      else toast.error(WHY[now]?.() ?? 'Sem a permissão, os lembretes não aparecem neste aparelho.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível ligar as notificações.')
    } finally {
      setBusy(false)
    }
  }
  return { busy, turnOn }
}

// Só aparece quando este aparelho não vai avisar.
export function PushNotice({ className }: { className?: string }) {
  const { state } = usePush()
  const { busy, turnOn } = useTurnOn()
  if (!state || state === 'on') return null
  return (
    <div className={cn('flex items-center gap-3 rounded-ctl bg-p-surface-2 px-3 py-2.5', className)}>
      <BellSlash size={20} weight="fill" aria-hidden className="shrink-0 text-p-ink-2" />
      <p className="min-w-0 flex-1 text-sm">{WHY[state]?.() ?? 'Este aparelho está sem notificações.'}</p>
      {state === 'off' && (
        <Button size="sm" onClick={turnOn} loading={busy} className="max-lg:h-11">
          Ligar
        </Button>
      )}
    </div>
  )
}
