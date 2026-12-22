'use client'

import { useSearchParams } from 'next/navigation'
import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { CaretLeft, CaretRight, MagnifyingGlass, Plus } from '@phosphor-icons/react'
import type { Transaction } from '@/types/finance'
import { PageShell } from '@/components/layout/page-shell'
import { useRegister } from '@/components/layout/register-provider'
import { useTransactionDetail } from '@/components/transactions/detail-provider'
import { BadgeList, CategoryTile, TransactionRow, accountLabel, categoryIcon, txBadges, txTone } from '@/components/transactions/tx-parts'
import { Button, IconButton } from '@/components/ui/button'
import { DateRange } from '@/components/ui/date-range'
import { EmptyState } from '@/components/ui/empty-state'
import { Input, Select } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton } from '@/components/ui/skeleton'
import { dayHeading, fullDate, monthName, monthTitle, plural, shortDate } from '@/lib/client/format'
import { useFlashIds } from '@/lib/client/use-flash'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { dateInMonth, monthKey } from '@/lib/domain/dates'
import { fromCents, toCents } from '@/lib/domain/money'
import { inPeriod, matchesQuery, parseQuery, type Period } from '@/lib/domain/search'
import { cn } from '@/lib/utils'

type Filter = 'tudo' | 'gastos' | 'recebidos' | 'recorrentes' | 'naoContam'

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'tudo', label: 'Tudo' },
  { value: 'gastos', label: 'Gastos' },
  { value: 'recebidos', label: 'Recebidos' },
  { value: 'recorrentes', label: 'Recorrentes' },
  { value: 'naoContam', label: 'Não contam' },
]

const PAGE = 25

function byNewest(a: Transaction, b: Transaction) {
  return b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)
}

// ?dia=2026-12-22 (tocar no dia, na régua do Início, ou no aviso de uma conta) abre só ele. A `key` recomeça a tela quando
// o endereço muda com ela aberta.
export function TransactionsView() {
  const asked = useSearchParams().get('dia')
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : null
  return <DayView key={day ?? ''} day={day} />
}

function DayView({ day }: { day: string | null }) {
  const { data, isLoading, error, recurringIds, today } = useSnapshot()
  const register = useRegister()
  const detail = useTransactionDetail()

  const [filter, setFilter] = useState<Filter>('tudo')
  const [month, setMonth] = useState<string>(() => (day ? 'custom' : monthKey(today)))
  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  // só vale quando month === 'custom'
  const [period, setPeriod] = useState<Period>({ from: day, to: day })
  const [paged, setPaged] = useState<{ key: string; page: number }>({ key: '', page: 1 })
  const listTop = useRef<HTMLDivElement | null>(null)

  const txs = data?.transactions
  const flash = useFlashIds(useMemo(() => (txs ?? []).map((t) => t.id), [txs]))

  // meses que têm lançamento (mais novo primeiro), sempre com o de hoje
  const months = useMemo(() => {
    const set = new Set<string>([monthKey(today)])
    for (const t of txs ?? []) set.add(monthKey(t.date))
    return Array.from(set).sort().reverse()
  }, [txs, today])

  const filtered = useMemo(() => {
    if (!txs) return []
    const q = parseQuery(deferred)
    return txs
      .filter((t) => {
        // data escrita na busca procura no histórico todo, não só no mês escolhido
        if (month === 'custom' ? !inPeriod(t.date, period) : month !== 'all' && !q.hasDate && monthKey(t.date) !== month) return false
        if (filter === 'gastos' && t.type !== 'despesa') return false
        if (filter === 'recebidos' && t.type !== 'receita') return false
        if (filter === 'recorrentes' && !(recurringIds.has(t.id) || t.is_recurring)) return false
        if (filter === 'naoContam' && t.nature === 'comum') return false
        return matchesQuery(t, q)
      })
      .sort(byNewest)
  }, [txs, month, period, filter, deferred, recurringIds])

  // totais do que está na tela: só natureza comum e já realizado; estorno abate do gasto
  const totals = useMemo(() => {
    let income = 0
    let spent = 0
    let refunds = 0
    for (const t of filtered) {
      if (t.status === 'agendado') continue
      const c = toCents(t.amount)
      if (t.nature === 'estorno') refunds += c
      else if (t.nature === 'comum') {
        if (t.type === 'receita') income += c
        else spent += c
      }
    }
    return { income: fromCents(income), spent: fromCents(Math.max(0, spent - refunds)) }
  }, [filtered])

  // mudou filtro, período ou busca: volta para a primeira página
  const key = `${month}|${period.from}|${period.to}|${filter}|${deferred}`
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE))
  const page = paged.key === key ? Math.min(paged.page, pages) : 1
  const visible = useMemo(() => filtered.slice((page - 1) * PAGE, page * PAGE), [filtered, page])
  const goPage = (p: number) => {
    setPaged({ key, page: p })
    listTop.current?.scrollIntoView({ block: 'start' })
  }
  const manyMonths = month === 'all' || month === 'custom' || parseQuery(deferred).hasDate

  // lista do celular: agrupada por dia
  const groups = useMemo(() => {
    const out: Array<{ date: string; items: Transaction[] }> = []
    for (const t of visible) {
      const last = out[out.length - 1]
      if (last && last.date === t.date) last.items.push(t)
      else out.push({ date: t.date, items: [t] })
    }
    return out
  }, [visible])

  const idx = months.indexOf(month)
  const registerAction = (
    <>
      <Button variant="secondary" onClick={() => register.open('receita')}>
        Registrar ganho
      </Button>
      <Button onClick={() => register.open('despesa')}>
        <Plus size={18} weight="bold" aria-hidden />
        Registrar gasto
      </Button>
    </>
  )

  if (error && !data) {
    return (
      <PageShell title="Lançamentos">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar os lançamentos" text={error.message}>
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }

  const categories = data?.categories ?? []
  const accounts = data?.accounts ?? []
  const wallets = data?.wallets ?? []

  return (
    <PageShell
      title="Lançamentos"
      action={registerAction}
      cover={
        <div className="flex flex-col gap-3 pt-2 lg:pt-0">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <MagnifyingGlass size={20} weight="fill" aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-p-ink-2" />
              <Input
                type="search"
                aria-label="Buscar lançamentos"
                placeholder="Nome, valor ou data (12/12)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex items-center gap-1">
              <IconButton variant="secondary" aria-label="Mês anterior" disabled={idx === -1 || idx >= months.length - 1} onClick={() => setMonth(months[idx + 1])}>
                <CaretLeft size={20} weight="bold" aria-hidden />
              </IconButton>
              <Select aria-label="Mês" value={month} onChange={(e) => {
                  // ao escolher datas, começa pelo mês que estava na tela
                  if (e.target.value === 'custom' && idx !== -1) setPeriod({ from: `${month}-01`, to: dateInMonth(month, 31) })
                  setMonth(e.target.value)
                }} className="min-w-0 flex-1 lg:w-[200px] lg:flex-none">
                <option value="all">Todos os meses</option>
                <option value="custom">Escolher datas</option>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthTitle(m)}
                  </option>
                ))}
              </Select>
              <IconButton variant="secondary" aria-label="Próximo mês" disabled={idx <= 0} onClick={() => setMonth(months[idx - 1])}>
                <CaretRight size={20} weight="bold" aria-hidden />
              </IconButton>
            </div>
          </div>

          {month === 'custom' && <DateRange value={period} onChange={setPeriod} />}
        </div>
      }
    >
      <div className="flex flex-col gap-3 lg:gap-4">
        {/* filtros em pílula e totais */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div role="radiogroup" aria-label="Filtro" className="p-rolo flex gap-2 lg:flex-wrap">
            {FILTERS.map((f) => {
              const on = f.value === filter
              return (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setFilter(f.value)}
                  className={cn(
                    'h-11 shrink-0 rounded-pill border px-4 text-base font-medium transition-colors lg:h-10',
                    on ? 'border-p-brand bg-p-brand text-p-brand-ink' : 'border-p-field bg-p-surface text-p-ink hover:bg-p-surface-2',
                  )}
                >
                  {f.label}
                </button>
              )
            })}
          </div>
          <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-base text-p-ink-2" aria-live="polite">
            <span>
              {filtered.length} {plural(filtered.length, 'lançamento', 'lançamentos')}
            </span>
            {filter !== 'naoContam' && (
              <>
                <span>
                  Recebido <Money value={totals.income} tone="in" className="font-semibold" />
                </span>
                <span>
                  Gasto <Money value={totals.spent} tone="out" className="font-semibold" />
                </span>
              </>
            )}
          </p>
        </div>

        <div ref={listTop} className="-mt-3 scroll-mt-[calc(72px+env(safe-area-inset-top))] lg:-mt-4 lg:scroll-mt-6" aria-hidden />
        {isLoading || !data ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-card">
            <EmptyState
              icon="Receipt"
              title={query || filter !== 'tudo' ? 'Nenhum lançamento com esse filtro' : month === 'all' ? 'Nenhum lançamento ainda' : month === 'custom' ? 'Nenhum lançamento nessas datas' : `Nenhum lançamento em ${monthName(month)}`}
              text={query || filter !== 'tudo' ? 'Tire o filtro ou mude a busca para ver mais.' : 'Registre um gasto ou um ganho para começar.'}
            >
              {query && month !== 'all' && (
                <Button onClick={() => setMonth('all')}>Buscar em todos os meses</Button>
              )}
              {query || filter !== 'tudo' ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('')
                    setFilter('tudo')
                  }}
                >
                  Limpar filtros
                </Button>
              ) : (
                <Button onClick={() => register.open('despesa')}>Registrar gasto</Button>
              )}
            </EmptyState>
          </div>
        ) : (
          <>
            {/* computador: tabela com cabeçalho fixo */}
            <div className="hidden rounded-card bg-p-surface lg:block">
              <table className="w-full table-fixed border-separate border-spacing-0 text-base">
                <caption className="sr-only">Lançamentos</caption>
                <thead>
                  <tr className="text-left text-sm text-p-ink-2">
                    <th scope="col" className="sticky top-0 z-10 w-[104px] rounded-tl-card border-b border-p-line bg-p-surface px-4 py-3 font-medium">Data</th>
                    <th scope="col" className="sticky top-0 z-10 border-b border-p-line bg-p-surface px-2 py-3 font-medium">Descrição</th>
                    <th scope="col" className="sticky top-0 z-10 w-[160px] border-b border-p-line bg-p-surface px-2 py-3 font-medium">Categoria</th>
                    <th scope="col" className="sticky top-0 z-10 w-[128px] border-b border-p-line bg-p-surface px-2 py-3 font-medium">Conta</th>
                    <th scope="col" className="sticky top-0 z-10 w-[148px] rounded-tr-card border-b border-p-line bg-p-surface px-4 py-3 text-right font-medium">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((t) => (
                    <tr key={t.id} onClick={() => detail.open(t.id)} className={cn('cursor-pointer transition-colors hover:bg-p-surface-2', flash.has(t.id) && 'p-anim-flash')}>
                      <td className="border-b border-p-line px-4 py-3 align-middle tabular-nums text-p-ink-2">{manyMonths ? fullDate(t.date) : shortDate(t.date)}</td>
                      <td className="border-b border-p-line px-2 py-2.5 align-middle">
                        <button type="button" onClick={(e) => { e.stopPropagation(); detail.open(t.id) }} className="flex w-full items-center gap-3 text-left">
                          <CategoryTile icon={categoryIcon(categories, t)} size={36} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{t.description}</span>
                            <BadgeList badges={txBadges(t, recurringIds)} className="mt-0.5" />
                          </span>
                        </button>
                      </td>
                      <td className="truncate border-b border-p-line px-2 py-3 align-middle text-p-ink-2">{t.category}</td>
                      <td className="truncate border-b border-p-line px-2 py-3 align-middle text-p-ink-2">{accountLabel(accounts, t, wallets)}</td>
                      <td className="border-b border-p-line px-4 py-3 text-right align-middle font-medium">
                        <Money value={t.amount} tone={txTone(t)} signed className={t.nature !== 'comum' && t.nature !== 'estorno' ? 'text-p-ink-2' : undefined} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* celular: lista agrupada por dia */}
            <div className="flex flex-col gap-4 lg:hidden">
              {groups.map((g) => (
                <section key={g.date} className="overflow-hidden rounded-card bg-p-surface">
                  <h3 className="bg-p-surface-2 px-4 py-2 text-sm font-semibold">{dayHeading(g.date, today)}</h3>
                  <ul className="p-divide">
                    {g.items.map((t) => (
                      <li key={t.id}>
                        <TransactionRow tx={t} categories={categories} recurringIds={recurringIds} onOpen={detail.open} flash={flash.has(t.id)} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>

            <Pagination page={page} pageSize={PAGE} total={filtered.length} onChange={goPage} label="lançamentos" />
          </>
        )}
      </div>
    </PageShell>
  )
}
