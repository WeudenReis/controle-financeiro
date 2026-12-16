'use client'

import { useId } from 'react'
import type { Account, Wallet } from '@/types/finance'
import { cn } from '@/lib/utils'

// Onde o dinheiro entrou ou saiu: uma conta de banco, uma carteira ou nenhuma
export interface Place {
  account_id: string | null
  wallet_id: string | null
}

export const NO_PLACE: Place = { account_id: null, wallet_id: null }

// O escolhido é sólido da marca. Não aparece sem conta nem carteira.
export function PlacePicker({ accounts, wallets, value, onChange }: { accounts: Account[]; wallets: Wallet[]; value: Place; onChange: (p: Place) => void }) {
  const label = useId()
  const contas = accounts.filter((a) => a.type === 'BANK')
  if (contas.length + wallets.length === 0) return null
  const options: { key: string; name: string; place: Place }[] = [
    { key: 'none', name: 'Não informar', place: NO_PLACE },
    ...contas.map((a) => ({
      key: a.id,
      name: contas.filter((x) => x.bank_name === a.bank_name).length > 1 ? `${a.bank_name}, ${a.name}` : a.bank_name,
      place: { account_id: a.id, wallet_id: null },
    })),
    ...wallets.map((w) => ({ key: w.id, name: w.name, place: { account_id: null, wallet_id: w.id } })),
  ]
  return (
    <div className="flex flex-col gap-1.5">
      <span id={label} className="text-sm font-medium">
        Onde
      </span>
      <div role="radiogroup" aria-labelledby={label} className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = o.place.account_id === value.account_id && o.place.wallet_id === value.wallet_id
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.place)}
              className={cn(
                'h-11 max-w-full truncate rounded-pill border px-4 text-base font-medium transition-colors',
                on ? 'border-p-brand bg-p-brand text-p-brand-ink' : 'border-p-field bg-p-surface text-p-ink hover:bg-p-surface-2',
              )}
            >
              {o.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
