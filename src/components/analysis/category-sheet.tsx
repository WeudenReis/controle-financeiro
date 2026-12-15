'use client'

import { useMemo } from 'react'
import type { Transaction } from '@/types/finance'
import { TransactionRow } from '@/components/transactions/tx-parts'
import { useTransactionDetail } from '@/components/transactions/detail-provider'
import { Money } from '@/components/ui/money'
import { Sheet } from '@/components/ui/sheet'
import { monthName, plural } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { monthKey } from '@/lib/domain/dates'

interface Props {
  category: string | null
  month: string
  onClose: () => void
}

function byNewest(a: Transaction, b: Transaction) {
  return b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)
}

// Lançamentos de uma categoria no mês: o que contou como gasto e os estornos que abateram dele.
export function CategorySheet({ category, month, onClose }: Props) {
  const { data, recurringIds, summary } = useSnapshot()
  const detail = useTransactionDetail()

  const list = useMemo(() => {
    if (!data || !category) return []
    return data.transactions
      .filter(
        (t) =>
          t.category === category &&
          monthKey(t.date) === month &&
          t.status !== 'agendado' &&
          ((t.nature === 'comum' && t.type === 'despesa') || (t.nature === 'estorno' && t.type === 'despesa')),
      )
      .sort(byNewest)
  }, [data, category, month])

  const total = category ? summary(month).byCategory.find((c) => c.name === category)?.amount ?? 0 : 0
  const count = list.filter((t) => t.nature === 'comum').length

  return (
    <Sheet open={!!category} onClose={onClose} title={category ?? ''}>
      {data && category && (
        <div className="pb-2">
          <p className="flex flex-wrap items-baseline gap-x-2 text-base text-p-ink-2">
            <Money value={total} className="p-money-s text-p-ink" />
            <span>
              em {count} {plural(count, 'lançamento', 'lançamentos')} de {monthName(month)}
            </span>
          </p>
          <ul className="p-divide -mx-4 mt-3 border-t border-p-line lg:-mx-6">
            {list.map((t) => (
              <li key={t.id}>
                <TransactionRow tx={t} categories={data.categories} recurringIds={recurringIds} onOpen={detail.open} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  )
}
