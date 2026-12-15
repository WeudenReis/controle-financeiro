'use client'

import type { Category } from '@/types/finance'
import { CategoryTile } from '@/components/transactions/tx-parts'
import { Badge } from '@/components/ui/badge'
import { Money } from '@/components/ui/money'
import { monthName, shortDate } from '@/lib/client/format'
import type { Recurrence } from '@/lib/domain/types'
import { formatBRL } from '@/lib/domain/money'
import { scheduleLabel } from './recurring-utils'

export const recId = (r: Recurrence) => `${r.type}|${r.key}|${r.installmentTotal ?? 0}`

const iconOf = (cats: Category[], r: Recurrence) => cats.find((c) => c.name === r.category && c.type === r.type)?.icon

// "abr 2027" a partir de 'YYYY-MM'
export function monthYear(m: string): string {
  return `${monthName(m).slice(0, 3)} ${m.slice(0, 4)}`
}

export type RowMode = 'fixo' | 'parcela' | 'receita' | 'encerrado'

interface Props {
  r: Recurrence
  categories: Category[]
  mode: RowMode
  onOpen: (r: Recurrence) => void
}

// Linha de recorrente: ícone, nome com selos, o que vale para a lista; valor à direita.
export function RecRow({ r, categories, mode, onOpen }: Props) {
  const tone = r.type === 'receita' ? 'in' : 'none'
  return (
    <button
      type="button"
      onClick={() => onOpen(r)}
      className="flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-p-surface-2 lg:px-5"
    >
      <CategoryTile icon={iconOf(categories, r)} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-base font-medium">{r.label}</span>
          {mode !== 'encerrado' && r.kind === 'variavel' && <Badge>varia</Badge>}
          {mode !== 'encerrado' && r.priceChangePct !== null && (
            <Badge tone={r.priceChangePct > 0 ? 'warn' : 'in'}>
              {r.priceChangePct > 0 ? 'subiu' : 'caiu'} {Math.abs(Math.round(r.priceChangePct))}%
            </Badge>
          )}
        </span>
        {mode === 'parcela' && r.installmentNumber !== null && r.installmentTotal !== null ? (
          <>
            <span className="mt-1 block text-sm text-p-ink-2">
              Parcela {r.installmentNumber} de {r.installmentTotal}, termina em {r.endMonth ? monthYear(r.endMonth) : 'data indefinida'}
            </span>
            <span
              className="mt-2 block h-2 overflow-hidden rounded-pill bg-p-surface-2"
              role="img"
              aria-label={`${r.installmentNumber} de ${r.installmentTotal} parcelas pagas`}
            >
              <span className="block h-full rounded-pill bg-p-brand" style={{ width: `${(r.installmentNumber / r.installmentTotal) * 100}%` }} />
            </span>
          </>
        ) : mode === 'encerrado' ? (
          <span className="mt-0.5 block text-sm text-p-ink-2">
            {r.kind === 'parcelado' && (r.remainingInstallments ?? 1) === 0 ? 'Quitado em' : 'Última vez em'} {shortDate(r.lastDate)} {r.lastDate.slice(0, 4)}
          </span>
        ) : (
          <span className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-p-ink-2">
            <span>{scheduleLabel(r)}</span>
            {r.nextDate && (r.frequency !== 'mensal' || !r.dayOfMonth) && <span>próxima em {shortDate(r.nextDate)}</span>}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right">
        <Money value={mode === 'fixo' && r.kind === 'variavel' ? r.averageAmount : r.amount} tone={tone} className="block text-base font-medium" />
        {mode === 'parcela' && r.remainingAmount !== null && <span className="block text-sm text-p-ink-2">faltam {formatBRL(r.remainingAmount)}</span>}
        {mode === 'fixo' && r.kind === 'variavel' && <span className="block text-sm text-p-ink-2">em média</span>}
        {(mode === 'fixo' || mode === 'receita') && r.kind !== 'variavel' && r.frequency !== 'mensal' && (
          <span className="block text-sm text-p-ink-2">{formatBRL(r.monthlyAmount)} por mês</span>
        )}
      </span>
    </button>
  )
}
