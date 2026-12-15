'use client'

// Menu de ações (⋯): painel flutuante com sombra, posicionado na janela (não é cortado pela rolagem do quadro).
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DotsThree } from '@phosphor-icons/react'
import { IconButton } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type MenuEntry =
  | { kind: 'item'; key: string; label: string; onSelect: () => void; danger?: boolean; disabled?: boolean; current?: boolean }
  | { kind: 'heading'; key: string; label: string }

const WIDTH = 224

export function Menu({ label, items, className, size = 'md' }: { label: string; items: MenuEntry[]; className?: string; size?: 'md' | 'sm' }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()

  const close = useCallback((restore = true) => {
    setOpen(false)
    setPos(null)
    if (restore) trigger.current?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    if (!open || !trigger.current) return
    const r = trigger.current.getBoundingClientRect()
    const left = Math.min(Math.max(8, r.right - WIDTH), window.innerWidth - WIDTH - 8)
    setPos({ left, top: r.bottom + 4, above: false })
  }, [open])

  // se não couber embaixo, abre para cima
  useLayoutEffect(() => {
    if (!open || !pos || pos.above || !panel.current || !trigger.current) return
    const h = panel.current.offsetHeight
    if (pos.top + h > window.innerHeight - 8) {
      const r = trigger.current.getBoundingClientRect()
      setPos({ left: pos.left, top: Math.max(8, r.top - 4 - h), above: true })
    }
  }, [open, pos])

  // foco no primeiro item assim que o painel está posicionado (invisível não recebe foco)
  const placed = pos !== null
  useEffect(() => {
    if (open && placed) panel.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true })
  }, [open, placed])

  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !trigger.current?.contains(t)) close(false)
    }
    const openedAt = Date.now()
    const scroll = (e: Event) => {
      // rolagem logo depois de abrir é do próprio navegador levando o botão para a vista
      if (Date.now() - openedAt < 400) return
      if (!panel.current?.contains(e.target as Node)) close(false)
    }
    const resize = () => close(false)
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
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
  }, [open, close])

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.preventDefault()
      close()
      return
    }
    if (e.key === 'Tab') {
      close(false)
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const els = Array.from(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])
    if (els.length === 0) return
    const i = els.indexOf(document.activeElement as HTMLElement)
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? els.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length
    els[next].focus()
  }

  // o menu mora dentro de itens arrastáveis: não deixa o toque virar arrasto
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()

  return (
    <>
      <IconButton
        ref={trigger}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        size={size}
        className={className}
        onPointerDown={stop}
        onMouseDown={stop}
        onTouchStart={stop}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
          }
        }}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
      >
        <DotsThree size={22} weight="bold" aria-hidden />
      </IconButton>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, width: WIDTH, visibility: pos ? 'visible' : 'hidden' }}
            className="p-anim-pop fixed z-[70] max-h-[70dvh] overflow-y-auto rounded-card border border-p-line bg-p-surface p-1 shadow-float"
          >
            {items.map((it) =>
              it.kind === 'heading' ? (
                <p key={it.key} role="presentation" className="px-3 pb-1 pt-3 text-sm font-medium text-p-ink-2">
                  {it.label}
                </p>
              ) : (
                <button
                  key={it.key}
                  type="button"
                  role="menuitem"
                  disabled={it.disabled}
                  onClick={() => {
                    close(false)
                    it.onSelect()
                  }}
                  className={cn(
                    'flex min-h-[44px] w-full items-center rounded-ctl px-3 text-left text-base transition-colors hover:bg-p-surface-2 focus-visible:bg-p-surface-2 disabled:cursor-not-allowed disabled:opacity-60',
                    it.danger ? 'text-p-out' : 'text-p-ink',
                    it.current && 'font-semibold',
                  )}
                >
                  {it.label}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
