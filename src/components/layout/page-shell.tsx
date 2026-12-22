'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMedia } from '@/components/recurring/use-media'
import { cn } from '@/lib/utils'

// lugar da ação na barra de cima do celular (mobile-nav)
export const TOP_ACTION_ID = 'acao-da-pagina'

interface PageShellProps {
  title: string
  // título à vista no computador, quando não é o nome da página (a data, no Início)
  heading?: string
  // ação principal: à direita do título no computador; no celular fica de fora (o "+" da barra de baixo registra)
  action?: React.ReactNode
  // 'barra' = no celular a ação vai na barra de cima, sem gastar uma linha da tela; true = linha própria
  actionOnMobile?: boolean | 'barra'
  // o que a página tem de mais importante: vai na capa, em pinho, acima da folha
  cover?: React.ReactNode
  children: React.ReactNode
}

const WIDTH = 'mx-auto w-full max-w-page px-4 lg:px-8'

// Capa e folha, iguais em todas as telas. No celular o título vai na barra de cima, que continua a capa.
export function PageShell({ title, heading = title, action, actionOnMobile = false, cover, children }: PageShellProps) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  // só depois de montar: o HTML que vem do servidor não sabe o tamanho da tela (até lá o CSS esconde a ação)
  const small = useMedia('(max-width: 1023px)') && !!slot
  useEffect(() => setSlot(document.getElementById(TOP_ACTION_ID)), [])

  const inBar = actionOnMobile === 'barra'
  const row = !!action && actionOnMobile === true
  return (
    <>
      <div className="p-capa">
        <div className={cn(WIDTH, 'lg:pt-6', cover ? 'pb-6 lg:pb-9' : row ? 'pb-4 lg:pb-6' : 'pb-2 lg:pb-6')}>
          {inBar && small && action && createPortal(action, slot)}
          <div className={cn('flex items-center justify-between gap-4 lg:min-h-[44px]', cover && 'lg:mb-6')}>
            <h1 className="p-title max-lg:sr-only">
              {heading !== title && <span className="sr-only">{title}, </span>}
              {heading}
            </h1>
            {action && !(inBar && small) && (
              <div className={cn('ml-auto flex flex-wrap items-center justify-end gap-2 max-sm:[&>button:not(:only-child)]:flex-1 max-sm:[&>button:not(:only-child)]:px-3', row ? 'max-sm:w-full' : 'max-lg:hidden')}>{action}</div>
            )}
          </div>
          {cover}
        </div>
      </div>
      <div className="flex flex-1 flex-col bg-p-side">
        <div className="p-folha flex-1">
          <div className={cn(WIDTH, 'pb-[calc(64px+env(safe-area-inset-bottom)+16px)] pt-4 lg:pb-12 lg:pt-8')}>{children}</div>
        </div>
      </div>
    </>
  )
}
