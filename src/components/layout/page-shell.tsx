'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMedia } from '@/components/recurring/use-media'
import { cn } from '@/lib/utils'

// lugar da ação na barra de cima do celular (mobile-nav)
export const TOP_ACTION_ID = 'acao-da-pagina'

interface PageShellProps {
  title: string
  // ação principal: à direita do título no computador; no celular fica de fora (o "+" da barra de baixo registra)
  action?: React.ReactNode
  // 'barra' = no celular a ação vai na barra de cima, sem gastar uma linha da tela; true = linha própria
  actionOnMobile?: boolean | 'barra'
  children: React.ReactNode
}

// Cabeçalho de página igual para todas as telas. No celular o título vai na barra de cima.
export function PageShell({ title, action, actionOnMobile = false, children }: PageShellProps) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  // só depois de montar: o HTML que vem do servidor não sabe o tamanho da tela (até lá o CSS esconde a ação)
  const small = useMedia('(max-width: 1023px)') && !!slot
  useEffect(() => setSlot(document.getElementById(TOP_ACTION_ID)), [])

  const inBar = actionOnMobile === 'barra'
  const row = !!action && actionOnMobile === true
  return (
    <div>
      {inBar && small && action && createPortal(action, slot)}
      <div className={cn('flex items-center justify-between gap-4 lg:mb-6', row ? 'mb-4' : 'max-lg:mb-0')}>
        <h1 className="p-title max-lg:sr-only">{title}</h1>
        {action && !(inBar && small) && (
          <div className={cn('ml-auto flex flex-wrap items-center justify-end gap-2 max-sm:[&>button:not(:only-child)]:flex-1 max-sm:[&>button:not(:only-child)]:px-3', row ? 'max-sm:w-full' : 'max-lg:hidden')}>{action}</div>
        )}
      </div>
      {children}
    </div>
  )
}
