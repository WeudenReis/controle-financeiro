'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Plus } from '@phosphor-icons/react'
import { CategorySheet } from '@/components/analysis/category-sheet'
import { CategorySpend } from '@/components/analysis/category-spend'
import { MonthSwitch } from '@/components/analysis/month-switch'
import { Composition, ExcludedBlock, IncomeBlock, InsightList, PeopleList, SavingTips, TopExpenses, hasExcluded } from '@/components/analysis/parts'
import { MonthBar } from '@/components/dashboard/month-bar'
import { PageShell } from '@/components/layout/page-shell'
import { useRegister } from '@/components/layout/register-provider'
import { useTransactionDetail } from '@/components/transactions/detail-provider'
import { Button } from '@/components/ui/button'
import { buttonClasses } from '@/components/ui/button-styles'
import { EmptyState } from '@/components/ui/empty-state'
import { Card } from '@/components/ui/section'
import { Skeleton } from '@/components/ui/skeleton'
import { monthName } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { monthKey } from '@/lib/domain/dates'
import { peopleFlow, savingTips } from '@/lib/domain/spending'

// O gráfico (recharts) pesa mais que o resto da tela junta: chega depois, sem segurar os números
const EvolutionChart = dynamic(() => import('@/components/analysis/evolution-chart').then((m) => m.EvolutionChart), {
  ssr: false,
  loading: () => <div className="h-[280px]" aria-hidden />,
})

const SHOWN_ELSEWHERE = new Set(['comprometido', 'maior-gasto', 'ganho-extra'])
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

// Mês da URL (?m=2026-12): inválido ou no futuro vira o mês de hoje.
function parseMonth(raw: string | null, current: string): string {
  if (!raw || !MONTH_RE.test(raw)) return current
  return raw > current ? current : raw
}

export function AnalysisView() {
  const snap = useSnapshot()
  const { data, error, isLoading, summary, historyFor, insightsFor, today, recurringIds } = snap
  const register = useRegister()
  const detail = useTransactionDetail()
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [openCategory, setOpenCategory] = useState<string | null>(null)

  const current = monthKey(today)
  const month = parseMonth(params.get('m'), current)

  function goMonth(m: string) {
    router.push(m === current ? pathname : `${pathname}?m=${m}`, { scroll: false })
  }

  // meses com lançamento: define até onde o seletor volta e se há mês anterior para mostrar
  const monthsWithData = useMemo(() => {
    const set = new Set<string>()
    for (const t of data?.transactions ?? []) set.add(monthKey(t.date))
    return Array.from(set).sort()
  }, [data])
  const earliest = monthsWithData[0] ?? current
  const hasMonthData = monthsWithData.includes(month)
  const previousWithData = [...monthsWithData].reverse().find((m) => m < month) ?? null

  const switcher = (cls?: string) => <MonthSwitch month={month} current={current} earliest={earliest} onChange={goMonth} className={cls} />

  if (error && !data) {
    return (
      <PageShell title="Análise">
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
      <PageShell title="Análise">
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-6" aria-busy="true" aria-label="Carregando">
          <Skeleton className="h-52 lg:col-span-8" />
          <Skeleton className="h-52 lg:col-span-4" />
          <Skeleton className="h-72 lg:col-span-8" />
          <Skeleton className="h-72 lg:col-span-4" />
        </div>
      </PageShell>
    )
  }

  const registerButton = (
    <Button onClick={() => register.open('despesa')}>
      <Plus size={18} weight="bold" aria-hidden />
      Registrar gasto
    </Button>
  )

  if (!hasMonthData) {
    return (
      <PageShell title="Análise" action={switcher()}>
        <div className="mb-4 lg:hidden">{switcher('w-full')}</div>
        <div className="p-card">
          <EmptyState
            icon="ChartLineUp"
            title={`Nenhum lançamento em ${monthName(month)}`}
            text={previousWithData ? 'Registre um gasto ou veja um mês que já tem movimento.' : 'Registre o primeiro gasto ou conecte o banco para o Poupi importar sozinho.'}
          >
            <Button onClick={() => register.open('despesa')}>Registrar gasto</Button>
            {previousWithData ? (
              <Button variant="secondary" onClick={() => goMonth(previousWithData)}>
                Ver mês anterior
              </Button>
            ) : (
              <Link href="/accounts" className={buttonClasses({ variant: 'secondary' })}>
                Conectar banco
              </Link>
            )}
          </EmptyState>
        </div>
      </PageShell>
    )
  }

  const sum = summary(month)
  const isCurrent = month === current
  const history = historyFor(12, current)
  // avisos que repetem um bloco desta mesma tela (comprometido, maior gasto, ganho extra) ficam de fora
  const insights = insightsFor(month).filter((i) => !SHOWN_ELSEWHERE.has(i.id))
  const rate = sum.savingsRate
  // sobra positiva já está no número e na barra; só o estouro precisa de aviso
  const note = rate !== null && rate < 0 ? `Saiu ${Math.round(-rate)}% a mais do que entrou.` : undefined
  const showExcluded = hasExcluded(sum)
  const tips = savingTips(data.transactions, month, recurringIds)
  const people = peopleFlow(data.transactions, month)
  const hasSpend = sum.byCategory.length > 0

  return (
    <PageShell title="Análise" action={switcher()}>
      <div className="mb-4 lg:hidden">{switcher('w-full')}</div>

      {/* Celular: uma coluna na ordem do DOM. Computador: 8 + 4 (os wrappers somem no celular com `contents`). */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="contents lg:col-span-8 lg:flex lg:flex-col lg:gap-6">
          <div className="order-1 lg:order-none">
            <MonthBar month={month} summary={sum} today={today} note={note} />
          </div>

          <Card title="Gasto por categoria" className="order-3 lg:order-none">
            {hasSpend ? (
              <>
                <CategorySpend items={sum.byCategory} categories={data.categories} budgets={data.budgets} onOpen={setOpenCategory} />
              </>
            ) : (
              <p className="py-3 text-base text-p-ink-2">Nenhum gasto em {monthName(month)} ainda.</p>
            )}
          </Card>

          {people.length > 0 && (
            <Card title="Pix para pessoas" className="order-4 lg:order-none">
              <PeopleList items={people} />
            </Card>
          )}

          <Card title="Evolução de 12 meses" className="order-9 lg:order-none">
            <EvolutionChart points={history} selected={month} onSelect={goMonth} />
          </Card>


          {showExcluded && (
            <Card title="Fora dos gastos" className="order-10 lg:order-none">
              <ExcludedBlock month={month} sum={sum} isCurrent={isCurrent} />
            </Card>
          )}
        </div>

        <div className="contents lg:col-span-4 lg:flex lg:flex-col lg:gap-6">
          {tips.length > 0 && (
            <Card title="Onde dá para economizar" className="order-2 lg:order-none">
              <SavingTips items={tips} />
            </Card>
          )}

          <Card title={`Recebido em ${monthName(month)}`} className="order-5 lg:order-none">
            <IncomeBlock month={month} sum={sum} categories={data.categories} />
          </Card>

          {sum.expenses > 0 && (
            <Card title="Fixos, parcelas e variáveis" className="order-6 lg:order-none">
              <Composition sum={sum} />
            </Card>
          )}

          {insights.length > 0 && (
            <Card title="Vale olhar" className="order-7 lg:order-none">
              <InsightList items={insights} />
            </Card>
          )}
          {sum.topExpenses.length > 0 && (
            <Card title="Maiores gastos do mês" className="order-8 lg:order-none">
              <TopExpenses items={sum.topExpenses} onOpen={detail.open} />
            </Card>
          )}
        </div>
      </div>

      <CategorySheet category={openCategory} month={month} onClose={() => setOpenCategory(null)} />
    </PageShell>
  )
}
