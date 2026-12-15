'use client'

import type { Category } from '@/types/finance'
import { Badge } from '@/components/ui/badge'
import { Money } from '@/components/ui/money'
import { CategoryTile } from '@/components/transactions/tx-parts'
import { formatBRL } from '@/lib/domain/money'
import { cn } from '@/lib/utils'

interface CategoryRowProps {
  category: Category
  // gasto (ou recebido) neste mês, em reais
  amount: number
  // limite mensal em reais; só para gastos
  limit: number | null
  // false = só leitura ("Outros" dos recebidos não tem o que mudar)
  editable: boolean
  onOpen: () => void
}

// Uma categoria: ícone, nome, quanto foi no mês e, nos gastos, o limite com barra.
export function CategoryRow({ category, amount, limit, editable, onOpen }: CategoryRowProps) {
  const expense = category.type === 'despesa'
  const hasLimit = expense && limit !== null && limit > 0
  const ratio = hasLimit ? amount / (limit as number) : 0
  const over = hasLimit && amount > (limit as number)
  const pct = Math.min(100, Math.round(ratio * 100))

  const body = (
    <>
      <CategoryTile icon={category.icon} size={40} className="row-start-1" />
      <span className="row-start-1 block min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-base font-medium">{category.name}</span>
          {over && <Badge tone="out">Passou do limite</Badge>}
        </span>
        <span className="block text-sm text-p-ink-2">
          {amount > 0 ? (expense ? 'Gasto neste mês' : 'Recebido neste mês') : expense ? 'Sem gasto neste mês' : 'Nada recebido neste mês'}
        </span>
      </span>
      <Money value={amount} className={cn('row-start-1 text-right text-base font-semibold lg:col-start-4', over && 'text-p-out')} />
      {hasLimit && (
        <span className="col-span-2 col-start-2 row-start-2 block lg:col-span-1 lg:col-start-3 lg:row-start-1">
          <span
            role="progressbar"
            aria-label={`Gasto de ${category.name} em relação ao limite`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="block h-2 overflow-hidden rounded-pill bg-p-surface-2"
          >
            <span className={cn('block h-full rounded-pill', over ? 'bg-p-out' : 'bg-p-brand')} style={{ width: `${pct}%` }} />
          </span>
          <span className="mt-1 block text-sm text-p-ink-2">de {formatBRL(limit as number)} de limite</span>
        </span>
      )}
    </>
  )

  const cls =
    'grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 text-left lg:grid-cols-[auto_minmax(0,1fr)_minmax(180px,300px)_120px] lg:gap-x-6 lg:px-5'

  if (!editable) return <div className={cls}>{body}</div>
  return (
    <button type="button" onClick={onOpen} className={cn(cls, 'transition-colors hover:bg-p-surface-2')}>
      {body}
    </button>
  )
}
