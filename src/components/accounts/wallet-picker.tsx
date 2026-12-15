'use client'

import { useId } from 'react'
import type { Wallet } from '@/types/finance'
import { cn } from '@/lib/utils'

// "Onde": Nenhuma carteira ou uma das carteiras. O escolhido é sólido da marca. Não aparece sem carteira.
export function WalletPicker({ wallets, value, onChange }: { wallets: Wallet[]; value: string | null; onChange: (id: string | null) => void }) {
  const label = useId()
  if (wallets.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <span id={label} className="text-sm font-medium">
        Onde
      </span>
      <div role="radiogroup" aria-labelledby={label} className="flex flex-wrap gap-2">
        {[{ id: null as string | null, name: 'Nenhuma carteira' }, ...wallets].map((w) => {
          const on = w.id === value
          return (
            <button
              key={w.id ?? 'none'}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(w.id)}
              className={cn(
                'h-11 rounded-pill border px-4 text-base font-medium transition-colors',
                on ? 'border-p-brand bg-p-brand text-p-brand-ink' : 'border-p-field bg-p-surface text-p-ink hover:bg-p-surface-2',
              )}
            >
              {w.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
