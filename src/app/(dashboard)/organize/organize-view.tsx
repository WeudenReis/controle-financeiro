'use client'

import { useMemo, useState } from 'react'
import { Check } from '@phosphor-icons/react'
import type { TransactionNature, TransactionType } from '@/types/finance'
import { PageShell } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Select } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { Pagination } from '@/components/ui/pagination'
import { Segmented } from '@/components/ui/segmented'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { plural, shortDate } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { formatBRL, fromCents, toCents } from '@/lib/domain/money'
import { pendingParties, type PendingParty } from '@/lib/domain/organize'

const PAGE = 8
const PIX = 'Pix e transferências'

interface Choice {
  label: string
  category?: string
  nature?: TransactionNature
}

// Um toque resolve a maioria; o resto fica no seletor.
const QUICK: Record<TransactionType, Choice[]> = {
  despesa: ['Alimentação', 'Mercado', 'Transporte', 'Lazer', 'Compras', 'Moradia'].map((c) => ({ label: c, category: c })),
  receita: [
    { label: 'Devolução de gasto', nature: 'estorno' },
    { label: 'Renda extra', category: 'Renda extra' },
    { label: 'Salário', category: 'Salário' },
    { label: 'Não é ganho meu', nature: 'ignorada' },
  ],
}

export function OrganizeView() {
  const { data, isLoading, categorize } = useSnapshot()
  const [type, setType] = useState<TransactionType>('despesa')
  const [page, setPage] = useState(1)

  const pending = useMemo(() => (data ? pendingParties(data.transactions, data.rules, type) : []), [data, type])
  const total = fromCents(pending.reduce((s, p) => s + toCents(p.total), 0))
  const pages = Math.max(1, Math.ceil(pending.length / PAGE))
  const current = Math.min(page, pages)
  const shown = pending.slice((current - 1) * PAGE, current * PAGE)
  const categories = (data?.categories ?? []).filter((c) => c.type === type && c.name !== PIX)
  const quick = QUICK[type].filter((q) => !q.category || categories.some((c) => c.name === q.category))

  function choose(p: PendingParty, c: Choice) {
    void categorize(p.txId, { category: c.category, nature: c.nature, apply_to_similar: true }).then(
      () => toast.success(`${p.label}: ${c.label}`),
      () => undefined,
    )
  }

  return (
    <PageShell title="Organizar">
      <div className="flex flex-col gap-4">
        <Segmented
          aria-label="O que organizar"
          value={type}
          onChange={(v) => {
            setType(v)
            setPage(1)
          }}
          options={[
            { value: 'despesa', label: 'Para quem foi' },
            { value: 'receita', label: 'De quem veio' },
          ]}
          className="sm:max-w-md"
        />

        {isLoading || !data ? (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-40" />
            ))}
          </div>
        ) : pending.length === 0 ? (
          <div className="p-card">
            <EmptyState icon="CheckCircle" title="Tudo organizado" text={type === 'despesa' ? 'Todo gasto tem uma categoria. Nome novo aparece aqui.' : 'Toda entrada tem uma origem. Nome novo aparece aqui.'} />
          </div>
        ) : (
          <>
            <p className="text-base text-p-ink-2">
              {type === 'despesa' ? 'O banco só diz que foi Pix. Toque no que é, e vale para todos os pagamentos dessa pessoa.' : 'Diga o que é cada entrada. Vale para todas as dessa pessoa.'}{' '}
              <span className="font-semibold text-p-ink">
                {plural(pending.length, 'Falta', 'Faltam')} {pending.length}, somando {formatBRL(total)}.
              </span>
            </p>
            <ul className="grid gap-3 lg:grid-cols-2 lg:gap-4">
              {shown.map((p) => (
                <li key={p.key} className="p-card flex flex-col gap-3 p-4 lg:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="break-words text-lg font-semibold">{p.label}</h2>
                      <p className="text-base text-p-ink-2">
                        {p.count === 1 ? `Uma vez, em ${shortDate(p.lastDate)}` : `${p.count} vezes, de ${formatBRL(p.min)} a ${formatBRL(p.max)}`}
                      </p>
                    </div>
                    <Money value={p.total} tone={type === 'receita' ? 'in' : 'none'} className="shrink-0 text-lg font-semibold" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {quick.map((q) => (
                      <button
                        key={q.label}
                        type="button"
                        onClick={() => choose(p, q)}
                        aria-label={`${p.label}: ${q.label}`}
                        className="h-11 rounded-pill border border-p-field bg-p-surface px-4 text-base font-medium transition-colors hover:border-p-brand hover:bg-p-brand hover:text-p-brand-ink lg:h-10"
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-2">
                    <Select
                      aria-label={`Outra categoria para ${p.label}`}
                      value=""
                      onChange={(e) => e.target.value && choose(p, { label: e.target.value, category: e.target.value })}
                      className="min-w-[150px] flex-1"
                    >
                      <option value="">Outra categoria</option>
                      {categories
                        .filter((c) => !quick.some((q) => q.category === c.name))
                        .map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                    </Select>
                    <Button variant="ghost" onClick={() => choose(p, { label: 'continua como Pix', category: PIX })}>
                      <Check size={18} aria-hidden />
                      Deixar como Pix
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <Pagination page={current} pageSize={PAGE} total={pending.length} label="nomes" onChange={setPage} />
          </>
        )}
      </div>
    </PageShell>
  )
}
