'use client'

import type { Budget, Category } from '@/types/finance'
import { CategoryTile } from '@/components/transactions/tx-parts'
import { Money } from '@/components/ui/money'
import { formatBRL } from '@/lib/domain/money'
import type { CategoryTotal } from '@/lib/domain/types'

interface Props {
  items: CategoryTotal[]
  categories: Category[]
  budgets: Budget[]
  onOpen: (category: string) => void
}

// Comparação com a média dos 3 meses anteriores: texto só quando há base.
export function comparison(c: CategoryTotal): { text: string; tone: 'out' | 'in' } | null {
  if (c.average3m === null) return null
  const diff = Math.round((c.amount - c.average3m) * 100) / 100
  if (Math.abs(diff) < 1) return null
  return diff > 0 ? { text: `${formatBRL(diff)} acima da média`, tone: 'out' } : { text: `${formatBRL(-diff)} abaixo da média`, tone: 'in' }
}

// Lista completa de gasto por categoria. A barra usa a mesma escala para todas; se há limite, um traço marca
// onde ele fica e o que passou dele fica em vermelho.
export function CategorySpend({ items, categories, budgets, onOpen }: Props) {
  const limitOf = (name: string) => budgets.find((b) => b.category === name)?.limit ?? null
  const scale = Math.max(0.01, ...items.map((c) => Math.max(c.amount, limitOf(c.name) ?? 0)))

  return (
    <ul className="-mx-2 flex flex-col">
      {items.map((c) => {
        const limit = limitOf(c.name)
        const over = limit !== null && c.amount > limit
        const cmp = comparison(c)
        const kept = (limit !== null ? Math.min(c.amount, limit) : c.amount) / scale
        const extra = over && limit !== null ? (c.amount - limit) / scale : 0
        return (
          <li key={c.name}>
            <button
              type="button"
              onClick={() => onOpen(c.name)}
              aria-label={`${c.name}: ${formatBRL(c.amount)}, ${Math.round(c.pct)}% do gasto. Ver lançamentos`}
              className="flex min-h-[64px] w-full items-start gap-3 rounded-ctl px-2 py-3 text-left transition-colors hover:bg-p-surface-2"
            >
              <CategoryTile icon={categories.find((k) => k.name === c.name && k.type === 'despesa')?.icon} size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-base font-medium">{c.name}</span>
                  <span className="shrink-0 text-base tabular-nums">
                    <Money value={c.amount} className="font-medium" />
                    <span className="ml-2 inline-block w-9 text-right text-sm normal-nums text-p-ink-2">{Math.round(c.pct)}%</span>
                  </span>
                </span>
                <span className="relative mt-2 block h-2 rounded-pill bg-p-surface-2" aria-hidden>
                  <span className="absolute inset-y-0 left-0 flex w-full overflow-hidden rounded-pill">
                    <span className="h-full bg-p-regua" style={{ width: `${Math.max(c.amount > 0 ? 1 : 0, kept * 100)}%` }} />
                    {extra > 0 && <span className="h-full bg-p-out" style={{ width: `${extra * 100}%` }} />}
                  </span>
                  {limit !== null && <span className="absolute -bottom-1 -top-1 w-[2px] -translate-x-1/2 rounded-pill bg-p-ink" style={{ left: `${(limit / scale) * 100}%` }} />}
                </span>
                {(cmp || limit !== null) && (
                  <span className="mt-1.5 flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-sm">
                    {cmp ? <span className={cmp.tone === 'out' ? 'text-p-out' : 'text-p-in'}>{cmp.text}</span> : <span />}
                    {limit !== null && (
                      <span className={over ? 'font-medium text-p-out' : 'text-p-ink-2'}>
                        {over ? `Passou ${formatBRL(c.amount - limit)} do limite de ${formatBRL(limit)}` : `Limite de ${formatBRL(limit)}`}
                      </span>
                    )}
                  </span>
                )}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
