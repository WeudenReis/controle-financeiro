'use client'

import { Moon, Sun } from '@phosphor-icons/react'
import { useTheme } from 'next-themes'
import { useSyncExternalStore } from 'react'
import { cn } from '@/lib/utils'

const noop = () => () => {}

// Alterna claro e escuro. `onSide` = sobre a barra lateral (pinho). `label` mostra o texto ao lado do ícone.
export function ThemeToggle({ className, onSide = false, label = false }: { className?: string; onSide?: boolean; label?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme()
  // só sabemos o tema real no navegador; no servidor mostramos o claro (padrão)
  const mounted = useSyncExternalStore(noop, () => true, () => false)
  const dark = mounted && resolvedTheme === 'dark'
  const Ico = dark ? Sun : Moon
  const text = dark ? 'Tema claro' : 'Tema escuro'
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={text}
      title={text}
      className={cn(
        'inline-flex h-11 items-center gap-3 rounded-ctl px-3 text-base transition-colors',
        onSide ? 'text-p-side-ink-2 hover:bg-p-side-2 hover:text-p-side-ink' : 'text-p-ink-2 hover:bg-p-surface-2 hover:text-p-ink',
        className,
      )}
    >
      <Ico size={20} weight="fill" aria-hidden />
      {label && <span>{text}</span>}
    </button>
  )
}
