'use client'

import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from '@phosphor-icons/react'
import { IconButton } from './button'
import { cn } from '@/lib/utils'

// Folha de baixo no celular e diálogo central de 520px no computador: o mesmo componente.
// Véu na tela inteira, Esc e clique fora fecham, o foco fica preso dentro, o fundo não rola.

interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  // título só para leitor de tela (quando o conteúdo já traz o próprio cabeçalho)
  hideTitle?: boolean
  children: React.ReactNode
  // rodapé fixo (botões de ação)
  footer?: React.ReactNode
  // 'sm' para confirmações
  size?: 'md' | 'sm'
  // true = fica acima de outra folha (ex.: confirmar apagar dentro do detalhe)
  stacked?: boolean
  // true = o conteúdo traz o próprio rodapé fixo (<StickyActions>): tira o respiro de baixo
  stickyFooter?: boolean
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

let lockCount = 0
let savedOverflow = ''
let savedPadding = ''

function lockScroll() {
  if (lockCount++ === 0) {
    const body = document.body
    savedOverflow = body.style.overflow
    savedPadding = body.style.paddingRight
    const bar = window.innerWidth - document.documentElement.clientWidth
    body.style.overflow = 'hidden'
    if (bar > 0) body.style.paddingRight = `${bar}px`
  }
}

function unlockScroll() {
  if (--lockCount === 0) {
    document.body.style.overflow = savedOverflow
    document.body.style.paddingRight = savedPadding
  }
}

export function Sheet({ open, onClose, title, hideTitle = false, children, footer, size = 'md', stacked = false, stickyFooter = false }: SheetProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    lockScroll()
    const panel = panelRef.current
    // foca o campo marcado com autoFocus; se não houver, o primeiro item focável do corpo
    const auto = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel?.querySelector<HTMLElement>('[data-sheet-body] :is(a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]))')
    ;(auto ?? panel)?.focus({ preventScroll: true })
    return () => {
      unlockScroll()
      previous?.focus?.({ preventScroll: true })
    }
  }, [open])

  // o botão tocado sumiu (a ação dele já foi feita) e levou o foco junto: devolve para a folha, senão o Esc não fecha
  useEffect(() => {
    if (open && document.activeElement === document.body) panelRef.current?.focus({ preventScroll: true })
  })

  if (!open || typeof document === 'undefined') return null

  function onKeyDown(e: React.KeyboardEvent) {
    // eventos de uma folha aberta por cima (portal) também sobem pela árvore do React: ignora
    if (!panelRef.current?.contains(e.target as Node)) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      onCloseRef.current()
      return
    }
    if (e.key !== 'Tab' || !panelRef.current) return
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null)
    if (items.length === 0) {
      e.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      className={cn('p-veil p-anim-fade fixed inset-0 flex items-end justify-center lg:items-center', stacked ? 'z-[60]' : 'z-50')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={cn(
          'p-anim-sheet lg:p-anim-pop flex w-full max-h-[92dvh] flex-col rounded-t-card border border-p-line bg-p-surface shadow-float outline-none',
          'lg:max-h-[88vh] lg:rounded-card',
          size === 'md' ? 'lg:w-[520px]' : 'lg:w-[420px]',
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-4 pb-1 pt-4 lg:px-6 lg:pt-5">
          <h2 id={titleId} className={cn('font-serif text-[24px] font-normal leading-tight', hideTitle && 'sr-only')}>
            {title}
          </h2>
          <IconButton aria-label="Fechar" onClick={() => onCloseRef.current()} className="-mr-2 -mt-1.5 ml-auto">
            <X size={20} weight="bold" aria-hidden />
          </IconButton>
        </div>
        <div data-sheet-body className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 lg:px-6', stickyFooter ? 'pb-0' : 'pb-4')}>
          {children}
        </div>
        {footer && (
          <div className="shrink-0 border-t border-p-line px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 lg:px-6 lg:pb-5">
            {footer}
          </div>
        )}
        {!footer && !stickyFooter && <div className="shrink-0 pb-safe" />}
      </div>
    </div>,
    document.body,
  )
}

// Rodapé que fica colado no fim da área rolável da folha (botões de ação de um formulário longo).
export function StickyActions({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'sticky bottom-0 -mx-4 mt-5 border-t border-p-line bg-p-surface px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 lg:-mx-6 lg:rounded-b-card lg:px-6 lg:pb-5',
        className,
      )}
    >
      {children}
    </div>
  )
}
