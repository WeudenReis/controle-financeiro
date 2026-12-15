'use client'

import { useMemo, useState } from 'react'
import { MarkBlock } from '@/components/recurring/mark-block'
import { RecRow, recId, type RowMode } from '@/components/recurring/rec-rows'
import { RecurringSheet } from '@/components/recurring/rec-sheet'
import { RecTabs } from '@/components/recurring/rec-tabs'
import { candidateGroups, recurringTotals } from '@/components/recurring/recurring-utils'
import { UpcomingCard } from '@/components/recurring/upcoming-card'
import { PageShell } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Money } from '@/components/ui/money'
import { Card } from '@/components/ui/section'
import { Skeleton } from '@/components/ui/skeleton'
import { formatBRL } from '@/lib/domain/money'
import { useSnapshot } from '@/lib/client/use-snapshot'
import type { Recurrence } from '@/lib/domain/types'

type Tab = 'fixos' | 'parcelas' | 'receitas' | 'encerrados'

const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'fixos', label: 'Gastos fixos' },
  { value: 'parcelas', label: 'Parcelas' },
  { value: 'receitas', label: 'Receitas' },
  { value: 'encerrados', label: 'Encerrados' },
]

const MODE: Record<Tab, RowMode> = { fixos: 'fixo', parcelas: 'parcela', receitas: 'receita', encerrados: 'encerrado' }

const byMonthly = (a: Recurrence, b: Recurrence) => b.monthlyAmount - a.monthlyAmount || a.label.localeCompare(b.label)

export function RecurringView() {
  const { data, error, isLoading, recurrences, upcoming, today } = useSnapshot()
  const [tab, setTab] = useState<Tab>('fixos')
  const [openId, setOpenId] = useState<string | null>(null)

  const lists = useMemo(() => {
    const active = recurrences.filter((r) => r.status === 'ativa')
    return {
      fixos: active.filter((r) => r.type === 'despesa' && r.kind !== 'parcelado').sort(byMonthly),
      parcelas: active.filter((r) => r.type === 'despesa' && r.kind === 'parcelado').sort(byMonthly),
      receitas: active.filter((r) => r.type === 'receita').sort(byMonthly),
      encerrados: recurrences.filter((r) => r.status === 'encerrada').sort((a, b) => b.lastDate.localeCompare(a.lastDate)),
    } satisfies Record<Tab, Recurrence[]>
  }, [recurrences])

  const totals = useMemo(() => recurringTotals(recurrences), [recurrences])
  const candidates = useMemo(
    () => (data ? candidateGroups(data.transactions, recurrences, data.recurrence_overrides, today) : []),
    [data, recurrences, today],
  )
  const next = upcoming(30)
  const openRec = openId ? recurrences.find((r) => recId(r) === openId) ?? null : null

  if (error && !data) {
    return (
      <PageShell title="Recorrentes">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar seus dados" text={error.message}>
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }
  if (isLoading || !data) {
    return (
      <PageShell title="Recorrentes">
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-6" aria-busy="true" aria-label="Carregando">
          <Skeleton className="h-40 lg:col-span-8" />
          <Skeleton className="h-72 lg:col-span-4" />
          <Skeleton className="h-72 lg:col-span-8" />
        </div>
      </PageShell>
    )
  }

  const none = recurrences.length === 0
  const list = lists[tab]
  const tabLine: Record<Tab, string | null> = {
    fixos: null,
    parcelas: lists.parcelas.length
      ? `Faltam ${formatBRL(lists.parcelas.reduce((s, r) => s + (r.remainingAmount ?? 0), 0))} no total, em ${lists.parcelas.length} ${lists.parcelas.length === 1 ? 'parcelamento' : 'parcelamentos'}.`
      : null,
    receitas: totals.income > 0 ? `Entram ${formatBRL(totals.income)} por mês de forma recorrente.` : null,
    encerrados: 'Pararam de vir. Se algum voltar a se repetir, ele reaparece sozinho nas outras abas.',
  }
  const emptyText: Record<Tab, string> = {
    fixos: 'Nenhum gasto fixo ativo.',
    parcelas: 'Nenhuma parcela em andamento.',
    receitas: 'Nenhuma receita recorrente detectada.',
    encerrados: 'Nada parou de vir.',
  }

  return (
    <PageShell title="Recorrentes">
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="contents lg:col-span-8 lg:flex lg:flex-col lg:gap-6">
          <section className="p-card order-1 p-4 lg:order-none lg:p-6" aria-label="Resumo dos fixos">
            {none ? (
              <p className="text-base text-p-ink-2">Ainda não há nada recorrente. Marque na mão o que se repete e o Poupi passa a acompanhar.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-lg text-p-ink-2">Seus fixos somam</span>
                  <Money value={totals.fixed} className="p-money-m" />
                  <span className="text-lg text-p-ink-2">por mês</span>
                </div>
                <p className="mt-2 text-base text-p-ink-2">
                  {totals.installments > 0 && (
                    <>
                      Mais <Money value={totals.installments} className="font-semibold text-p-ink" /> em parcelas.{' '}
                    </>
                  )}
                  {totals.pctOfIncome !== null && (
                    <>
                      Fixos e parcelas juntos são <strong className="font-semibold text-p-ink">{totals.pctOfIncome}%</strong> do que você recebe todo mês.
                    </>
                  )}
                </p>
              </>
            )}
          </section>

          <section className="order-3 flex flex-col gap-3 lg:order-none" aria-label="Lista de recorrentes">
            <RecTabs tabs={TABS} value={tab} onChange={setTab} idPrefix="rec" />
            <div id="rec-painel" role="tabpanel" aria-labelledby={`rec-${tab}`} className="p-card overflow-hidden">
              {none ? (
                <EmptyState
                  icon="ArrowsClockwise"
                  title="Nada recorrente detectado"
                  text="A detecção precisa de pelo menos 3 meses de lançamentos. Enquanto isso, você pode marcar na mão o que se repete, no bloco abaixo."
                />
              ) : (
                <>
                  {tabLine[tab] && <p className="border-b border-p-line px-4 py-3 text-base text-p-ink-2 lg:px-5">{tabLine[tab]}</p>}
                  {list.length === 0 ? (
                    <p className="px-4 py-6 text-base text-p-ink-2 lg:px-5">{emptyText[tab]}</p>
                  ) : (
                    <ul className="p-divide">
                      {list.map((r) => (
                        <li key={recId(r)}>
                          <RecRow r={r} categories={data.categories} mode={MODE[tab]} onOpen={(x) => setOpenId(recId(x))} />
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </section>

          <div className="order-4 lg:order-none">
            <MarkBlock candidates={candidates} defaultOpen={none} />
          </div>
        </div>

        <div className="contents lg:col-span-4 lg:flex lg:flex-col lg:gap-6">
          <Card title="Próximos 30 dias" className="order-2 lg:order-none">
            <UpcomingCard items={next} today={today} />
          </Card>
        </div>
      </div>

      <RecurringSheet rec={openRec} onClose={() => setOpenId(null)} />
    </PageShell>
  )
}
