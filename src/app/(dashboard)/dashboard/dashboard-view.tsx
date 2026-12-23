'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { CheckCircle, Info, Plus, Warning } from '@phosphor-icons/react'
import type { Goal, Transaction } from '@/types/finance'
import { WalletReminders } from '@/components/accounts/wallet-reminders'
import { MoneyPlaces } from '@/components/dashboard/money-places'
import { MonthRuler } from '@/components/dashboard/month-ruler'
import { NextUp, type NextMoney } from '@/components/dashboard/next-up'
import { TodayCard } from '@/components/dashboard/today-card'
import { useVault, VaultLine, VaultLink, VaultSheet } from '@/components/dashboard/vault'
import { PlanCard } from '@/components/plan/plan-card'
import { MOMENT_LABEL } from '@/components/plan/plan-utils'
import { PageShell } from '@/components/layout/page-shell'
import { useRegister } from '@/components/layout/register-provider'
import { CategoryTile, TransactionRow } from '@/components/transactions/tx-parts'
import { useTransactionDetail } from '@/components/transactions/detail-provider'
import { Button } from '@/components/ui/button'
import { buttonClasses } from '@/components/ui/button-styles'
import { EmptyState } from '@/components/ui/empty-state'
import { Money } from '@/components/ui/money'
import { Card } from '@/components/ui/section'
import { Skeleton } from '@/components/ui/skeleton'
import { longDay, monthName, plural } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { addDays, monthKey } from '@/lib/domain/dates'
import { formatBRL } from '@/lib/domain/money'
import { isScheduledBill } from '@/lib/domain/nature'
import { normalizeDescription } from '@/lib/domain/normalize'
import { pendingParties } from '@/lib/domain/organize'
import { invoiceInPlan } from '@/lib/domain/plan'
import { cardIds } from '@/lib/domain/summary'
import type { Insight } from '@/lib/domain/types'
import { moneyPlaces, openInvoices } from '@/lib/domain/wallets'

const LATEST = 6
const NEXT_DAYS = 14

function byNewest(a: Transaction, b: Transaction) {
  return b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)
}

export function DashboardView() {
  const snap = useSnapshot()
  const { data, error, isLoading, summary, upcoming, insights, today, recurringIds, goalProgress } = snap
  const register = useRegister()
  const detail = useTransactionDetail()
  const vault = useVault(data, today)
  const [vaultOpen, setVaultOpen] = useState(false)

  const month = monthKey(today)
  const sum = useMemo(() => summary(month), [summary, month])
  const latest = useMemo(() => (data ? data.transactions.filter((t) => t.status !== 'agendado').sort(byNewest).slice(0, LATEST) : []), [data])

  const plan = useMemo(() => {
    const planned = data?.plan.items.some((i) => i.kind === 'conta') ? snap.planMonth?.(month) : null
    return planned && planned.billsCount > 0 ? planned : null
  }, [data, snap, month])

  // dinheiro à vista: os recebimentos do plano; sem plano, a previsão dos recorrentes e os agendados
  const next = useMemo<NextMoney[]>(() => {
    if (!data) return []
    const end = addDays(today, NEXT_DAYS)
    const cards = cardIds(data.accounts)
    const scheduled = data.transactions.filter((t) => isScheduledBill(t, cards) && t.date >= today && t.date <= end)
    const out: NextMoney[] = scheduled.map((t) => ({ id: t.id, date: t.date, label: t.description, amount: t.amount, kind: 'sai' }))
    if (plan) {
      for (const s of plan.sides) if (!s.received && s.payday >= today && s.income > 0) out.push({ id: s.moment, date: s.payday, label: MOMENT_LABEL[s.moment], amount: s.income, kind: 'entra' })
      return out
    }
    const known = scheduled.map((t) => ({ key: normalizeDescription(t.description, t.merchant), date: t.date }))
    for (const u of upcoming(NEXT_DAYS)) {
      if (u.type !== 'despesa' || known.some((k) => k.key === u.key && Math.abs(Date.parse(k.date) - Date.parse(u.date)) <= 3 * 86400000)) continue
      out.push({ id: `${u.key}-${u.date}`, date: u.date, label: u.label, amount: u.amount, kind: 'sai' })
    }
    return out
  }, [data, today, upcoming, plan])

  // meta em destaque: a mais próxima do prazo (sem prazo vai por último)
  const featured = useMemo<Goal | null>(() => {
    const open = (data?.goals ?? []).filter((g) => !g.archived_at && !goalProgress(g).done)
    if (open.length === 0) return null
    return [...open].sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'))[0]
  }, [data, goalProgress])

  // Pix sem categoria: distorce "para onde foi"
  const unsorted = useMemo(() => {
    const list = data ? pendingParties(data.transactions, data.rules, 'despesa') : []
    return { count: list.length, total: list.reduce((s, p) => s + p.total, 0) }
  }, [data])

  const alerts = useMemo<Insight[]>(() => insights.filter((i) => i.tone !== 'neutro').slice(0, 2), [insights])

  const registerButton = (
    <Button onClick={() => register.open('despesa')}>
      <Plus size={18} weight="bold" aria-hidden />
      Registrar gasto
    </Button>
  )

  if (error && !data) {
    return (
      <PageShell title="Início">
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
      <PageShell title="Início" heading={longDay(today)} cover={<div className="h-[403px] lg:h-[234px]" aria-hidden />}>
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-6" aria-busy="true" aria-label="Carregando">
          <Skeleton className="h-52 lg:col-span-7" />
          <Skeleton className="h-52 lg:col-span-5" />
          <Skeleton className="h-72 lg:col-span-7" />
          <Skeleton className="h-72 lg:col-span-5" />
        </div>
      </PageShell>
    )
  }

  if (data.transactions.length === 0) {
    return (
      <PageShell title="Início" action={registerButton}>
        <div className="p-card">
          <EmptyState icon="Receipt" title="Nada por aqui ainda" text="Registre o primeiro gasto ou conecte o banco para o Poupi importar sozinho.">
            <Button onClick={() => register.open('despesa')}>Registrar gasto</Button>
            <Link href="/accounts" className={buttonClasses({ variant: 'secondary' })}>
              Conectar banco
            </Link>
          </EmptyState>
        </div>
      </PageShell>
    )
  }

  const topCategories = sum.byCategory.slice(0, 5)
  const topAmount = topCategories[0]?.amount ?? 0
  const money = moneyPlaces(data)
  const progress = featured ? goalProgress(featured) : null

  return (
    <PageShell
      title="Início"
      heading={longDay(today)}
      action={registerButton}
      cover={
        <div className="flex flex-col gap-6 pt-3 lg:grid lg:grid-cols-12 lg:items-end lg:gap-12 lg:pt-0">
          {data.accounts.length + data.wallets.length > 0 && (
            <div className="lg:col-span-6">
              <MoneyPlaces places={money.places} total={money.total} invoices={openInvoices(data.accounts)} planned={!!snap.daily && !!snap.planInput && invoiceInPlan(snap.planInput, month)} vault={vault && <VaultLine view={vault} onOpen={() => setVaultOpen(true)} />} />
            </div>
          )}
          <div className="min-w-0 lg:col-span-6 lg:last:only:col-span-12">
            <MonthRuler data={data} today={today} summary={sum} />
          </div>
        </div>
      }
    >
      {/* Celular: uma coluna na ordem do DOM. Computador: 7 + 5 (os wrappers somem no celular com `contents`). */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-6">
          {snap.daily && <TodayCard daily={snap.daily} data={data} now={new Date()} className="order-1 lg:order-none" />}

          <WalletReminders data={data} today={today} className="order-1 lg:order-none" />

          <NextUp money={next} today={today} until={addDays(today, NEXT_DAYS)} className="order-1 lg:order-none" />

          <Card title="Para onde foi" href="/analysis" linkLabel="Ver análise" className="order-2 lg:order-none">
            {topCategories.length === 0 ? (
              <p className="py-3 text-base text-p-ink-2">Nenhum gasto em {monthName(month)} ainda.</p>
            ) : (
              <ul className="flex flex-col gap-4 pt-1">
                {topCategories.map((c) => (
                  <li key={c.name} className="flex items-center gap-3">
                    <CategoryTile icon={data.categories.find((k) => k.name === c.name && k.type === 'despesa')?.icon} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-base font-medium">{c.name}</span>
                        <span className="shrink-0 text-base tabular-nums">
                          <Money value={c.amount} className="font-medium" />
                          <span className="ml-2 text-sm normal-nums text-p-ink-2">{Math.round(c.pct)}%</span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-pill bg-p-surface-2" aria-hidden>
                        <div className="h-full rounded-pill bg-p-regua" style={{ width: `${topAmount > 0 ? Math.max(3, (c.amount / topAmount) * 100) : 0}%` }} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Meta em destaque" href="/goals" linkLabel="Ver metas" className="order-4 lg:order-none">
            {featured && progress ? (
              <Link href={`/goals?m=${featured.id}`} aria-label={`Abrir a meta ${featured.name}`} className="flex flex-col gap-3 rounded-ctl pt-1">
                <div className="flex items-center gap-3">
                  <CategoryTile icon={featured.icon} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-semibold">{featured.name}</p>
                    <p className="text-base text-p-ink-2">
                      {formatBRL(progress.saved)} de {formatBRL(featured.target)}
                    </p>
                  </div>
                  <span className="text-lg font-semibold">{Math.round(progress.pct)}%</span>
                </div>
                <div className="h-3 overflow-hidden rounded-pill bg-p-surface-2" role="img" aria-label={`${Math.round(progress.pct)}% da meta ${featured.name}`}>
                  <div className="h-full rounded-pill bg-p-accent" style={{ width: `${Math.max(progress.pct > 0 ? 2 : 0, progress.pct)}%` }} />
                </div>
                {progress.requiredPerMonth !== null && featured.deadline && !progress.overdue && (
                  <p className="text-base text-p-ink-2">{formatBRL(progress.requiredPerMonth)} por mês até o prazo</p>
                )}
              </Link>
            ) : (
              <EmptyState icon="Target" title="Crie sua primeira meta" text="Um carro, uma viagem, a reserva de emergência." className="py-4">
                <Link href="/goals" className={buttonClasses({ variant: 'secondary' })}>
                  Criar meta
                </Link>
              </EmptyState>
            )}
          </Card>

          {unsorted.total > 0 && (
            <section aria-label="Gastos sem destino" className="p-card order-2 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between lg:order-none lg:p-6">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold">{formatBRL(unsorted.total)} sem destino</h2>
                <p className="mt-0.5 text-base text-p-ink-2">
                  {unsorted.count} {plural(unsorted.count, 'nome', 'nomes')} sem categoria
                </p>
              </div>
              <Link href="/organize" className={buttonClasses({})}>
                Organizar
              </Link>
            </section>
          )}
        </div>

        <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-6">
          {plan && <PlanCard view={plan} className="order-1 lg:order-none" />}

          {alerts.length > 0 && (
            <Card title="Vale olhar" className="order-4 lg:order-none">
              <ul className="flex flex-col gap-4 pt-1">
                {alerts.map((a) => (
                  <li key={a.id} className="flex gap-3">
                    <span className={a.tone === 'atencao' ? 'text-p-warn' : 'text-p-in'}>
                      {a.tone === 'atencao' ? <Warning size={22} weight="fill" aria-hidden /> : a.tone === 'bom' ? <CheckCircle size={22} weight="fill" aria-hidden /> : <Info size={22} weight="fill" aria-hidden />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-base font-semibold">{a.title}</p>
                      <p className="text-base text-p-ink-2">{a.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Últimos lançamentos" href="/transactions" linkLabel="Ver todos" className="order-5 lg:order-none" bodyClassName="pb-2 pt-1">
            <ul className="p-divide">
              {latest.map((t) => (
                <li key={t.id}>
                  <TransactionRow tx={t} categories={data.categories} recurringIds={recurringIds} onOpen={detail.open} />
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      {vault && (
        <>
          <VaultLink onAsk={() => setVaultOpen(true)} />
          <VaultSheet view={vault} open={vaultOpen} onClose={() => setVaultOpen(false)} />
        </>
      )}
    </PageShell>
  )
}
