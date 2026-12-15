'use client'

import { useRef } from 'react'
import { cn } from '@/lib/utils'

export interface RecTab<T extends string> {
  value: T
  label: string
}

// Abas da tela: o escolhido é sólido da marca. Setas do teclado trocam de aba.
export function RecTabs<T extends string>({ tabs, value, onChange, idPrefix }: { tabs: RecTab<T>[]; value: T; onChange: (v: T) => void; idPrefix: string }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  function onKey(e: React.KeyboardEvent, i: number) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    onChange(tabs[n].value)
    refs.current[n]?.focus()
  }
  return (
    <div role="tablist" aria-label="Tipo de recorrente" className="flex gap-1 rounded-ctl bg-p-surface-2 p-1 max-[379px]:grid max-[379px]:grid-cols-2">
      {tabs.map((t, i) => {
        const on = t.value === value
        return (
          <button
            key={t.value}
            ref={(el) => {
              refs.current[i] = el
            }}
            id={`${idPrefix}-${t.value}`}
            role="tab"
            type="button"
            aria-selected={on}
            aria-controls={`${idPrefix}-painel`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn('h-11 flex-1 whitespace-nowrap rounded-lg px-2 text-sm font-semibold transition-colors sm:px-3 sm:text-base', on ? 'bg-p-brand text-p-brand-ink' : 'text-p-ink-2 hover:text-p-ink')}
          >
            {t.label}
          </button>
        )
      })}
    </div>
  )
}
