'use client'

// Menu de ações (⋯): painel flutuante com sombra, posicionado na janela (não é cortado pela rolagem do quadro).
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, DotsThree } from '@phosphor-icons/react'
import { IconButton } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type MenuEntry =
  // checked: marca de escolhido à esquerda (o menu inteiro ganha a coluna da marca)
  | { kind: 'item'; key: string; label: string; onSelect: () => void; danger?: boolean; disabled?: boolean; current?: boolean; checked?: boolean }
  | { kind: 'heading'; key: string; label: string }
  | { kind: 'line'; key: string }

const WIDTH = 224

// Onde o menu nasce: o retângulo do botão, ou o ponto do clique (com altura zero).
export interface MenuAnchor {
  left: number
  right: number
  top: number
  bottom: number
}
export const anchorAt = (x: number, y: number): MenuAnchor => ({ left: x, right: x + WIDTH, top: y, bottom: y })

interface MenuPanelProps {
  id?: string
  label: string
  items: MenuEntry[]
  anchor: MenuAnchor
  // aparência do Notas do Mac (cores e linhas mais baixas no computador)
  mac?: boolean
  // restore: o foco volta para quem abriu
  onClose: (restore: boolean) => void
  // clique em quem abriu não conta como fora (ele mesmo fecha)
  owner?: React.RefObject<HTMLElement | null>
}

export function MenuPanel({ id, label, items, anchor, mac = false, onClose, owner }: MenuPanelProps) {
  const [top, setTop] = useState<number | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  // no celular a letra é maior: os nomes do Notas precisam de mais largura
  const width = mac && window.innerWidth < 1024 ? 264 : WIDTH
  const left = Math.min(Math.max(8, anchor.right - width), window.innerWidth - width - 8)
  const ticks = items.some((i) => i.kind === 'item' && i.checked !== undefined)

  // se não couber embaixo, abre para cima
  useLayoutEffect(() => {
    const h = panel.current?.offsetHeight ?? 0
    const below = anchor.bottom + 4
    setTop(below + h > window.innerHeight - 8 ? Math.max(8, anchor.top - 4 - h) : below)
  }, [anchor.bottom, anchor.top])

  // foco no primeiro item assim que o painel está posicionado (invisível não recebe foco)
  const placed = top !== null
  useEffect(() => {
    if (!placed) return
    // no Mac o menu abre sem nada destacado; a seta para baixo vai ao primeiro
    const first = mac ? null : panel.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')
    ;(first ?? panel.current)?.focus({ preventScroll: true })
  }, [placed, mac])

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !owner?.current?.contains(t)) close.current(false)
    }
    const openedAt = Date.now()
    const scroll = (e: Event) => {
      // rolagem logo depois de abrir é do próprio navegador levando o botão para a vista
      if (Date.now() - openedAt < 400) return
      if (!panel.current?.contains(e.target as Node)) close.current(false)
    }
    const resize = () => close.current(false)
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current(true)
    }
    document.addEventListener('keydown', esc)
    document.addEventListener('pointerdown', down, true)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', resize)
    return () => {
      document.removeEventListener('keydown', esc)
      document.removeEventListener('pointerdown', down, true)
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', resize)
    }
  }, [owner])

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.preventDefault()
      onClose(true)
      return
    }
    if (e.key === 'Tab') {
      onClose(false)
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const els = Array.from(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? [])
    if (els.length === 0) return
    const i = els.indexOf(document.activeElement as HTMLElement)
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? els.length - 1 : e.key === 'ArrowDown' ? (i + 1) % els.length : i <= 0 ? els.length - 1 : i - 1
    els[next].focus()
  }

  return createPortal(
    <div
      ref={panel}
      id={id}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={onKeyDown}
      onPointerLeave={(e) => mac && e.pointerType === 'mouse' && panel.current?.focus({ preventScroll: true })}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left, top: top ?? 0, width, visibility: placed ? 'visible' : 'hidden' }}
      className={cn('p-anim-pop fixed z-[70] max-h-[70dvh] overflow-y-auto rounded-card border border-p-line bg-p-surface p-1 shadow-float !outline-none', mac && 'notas-tema')}
    >
      {items.map((it) =>
        it.kind === 'line' ? (
          <div key={it.key} role="separator" className="mx-3 my-1 border-t border-p-line" />
        ) : it.kind === 'heading' ? (
          <p key={it.key} role="presentation" className="px-3 pb-1 pt-3 text-sm font-medium text-p-ink-2">
            {it.label}
          </p>
        ) : (
          <button
            key={it.key}
            type="button"
            role={it.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={it.checked}
            disabled={it.disabled}
            // o destaque acompanha o mouse, um item por vez
            onPointerMove={(e) => mac && e.pointerType === 'mouse' && e.currentTarget !== document.activeElement && e.currentTarget.focus({ preventScroll: true })}
            onClick={() => {
              onClose(false)
              it.onSelect()
            }}
            className={cn(
              'flex min-h-[44px] w-full items-center gap-2 rounded-ctl px-3 text-left text-base disabled:cursor-not-allowed disabled:opacity-60',
              it.danger ? 'text-p-out' : 'text-p-ink',
              mac ? '!outline-none focus:bg-n-accent focus:text-n-accent-ink lg:min-h-[30px] lg:text-[14px]' : 'transition-colors hover:bg-p-surface-2 focus-visible:bg-p-surface-2',
              it.current && 'font-semibold',
            )}
          >
            {ticks && <span className="w-4 shrink-0">{it.checked && <Check size={16} weight="bold" aria-hidden />}</span>}
            <span className={cn('min-w-0', mac && 'truncate')}>{it.label}</span>
          </button>
        ),
      )}
    </div>,
    document.body,
  )
}

interface MenuProps {
  label: string
  items: MenuEntry[]
  className?: string
  size?: 'md' | 'sm'
  mac?: boolean
  // botão com aparência própria, no lugar do ⋯ padrão
  bare?: boolean
  children?: React.ReactNode
}

export function Menu({ label, items, className, size = 'md', mac, bare = false, children }: MenuProps) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const open = anchor !== null

  // o menu mora dentro de itens arrastáveis: não deixa o toque virar arrasto
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  const show = () => setAnchor(trigger.current!.getBoundingClientRect())
  const props = {
    ref: trigger,
    'aria-label': label,
    title: bare ? label : undefined,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    'aria-controls': open ? id : undefined,
    className,
    onPointerDown: stop,
    onMouseDown: stop,
    onTouchStart: stop,
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        show()
      }
    },
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation()
      if (open) setAnchor(null)
      else show()
    },
  }
  const icon = children ?? <DotsThree size={22} weight="bold" aria-hidden />

  return (
    <>
      {bare ? (
        <button type="button" {...props}>
          {icon}
        </button>
      ) : (
        <IconButton size={size} {...props}>
          {icon}
        </IconButton>
      )}
      {anchor && (
        <MenuPanel
          id={id}
          label={label}
          items={items}
          anchor={anchor}
          mac={mac}
          owner={trigger}
          onClose={(restore) => {
            setAnchor(null)
            if (restore) trigger.current?.focus({ preventScroll: true })
          }}
        />
      )}
    </>
  )
}
