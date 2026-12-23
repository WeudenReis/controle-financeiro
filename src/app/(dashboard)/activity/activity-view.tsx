'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { MagnifyingGlass } from '@phosphor-icons/react'
import useSWR from 'swr'
import type { ActivityEntity, ActivityEntry } from '@/types/finance'
import { PageShell } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { DateRange } from '@/components/ui/date-range'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/field'
import { Icon } from '@/components/ui/icon'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/client/api'
import { capitalize } from '@/lib/client/format'
import { clockTime } from '@/lib/client/relative-time'
import { useFlashIds } from '@/lib/client/use-flash'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { addDays, todayBR } from '@/lib/domain/dates'
import { coverText } from '@/lib/domain/money'
import type { Period } from '@/lib/domain/search'
import { cn } from '@/lib/utils'

const PAGE = 25

type Filter = 'tudo' | 'lancamentos' | 'metas' | 'plano' | 'dividas' | 'bancos' | 'quadro' | 'notas' | 'acesso' | 'ajustes'

const FILTERS: Array<{ value: Filter; label: string; entities: ActivityEntity[] }> = [
  { value: 'tudo', label: 'Tudo', entities: [] },
  { value: 'lancamentos', label: 'Lançamentos', entities: ['transaction'] },
  { value: 'metas', label: 'Metas', entities: ['goal'] },
  { value: 'plano', label: 'Plano', entities: ['plan'] },
  { value: 'dividas', label: 'Dívidas', entities: ['debt'] },
  { value: 'bancos', label: 'Bancos', entities: ['bank', 'sync', 'wallet'] },
  { value: 'quadro', label: 'Quadro', entities: ['board', 'card'] },
  { value: 'notas', label: 'Notas', entities: ['note', 'reminder'] },
  { value: 'acesso', label: 'Acesso', entities: ['session'] },
  { value: 'ajustes', label: 'Ajustes', entities: ['settings', 'category', 'budget', 'rule', 'recurrence'] },
]

const ICON: Record<ActivityEntity, string> = {
  transaction: 'Receipt',
  category: 'Tag',
  rule: 'Repeat',
  recurrence: 'Repeat',
  goal: 'Target',
  debt: 'HandCoins',
  plan: 'ListChecks',
  budget: 'Percent',
  settings: 'GearSix',
  bank: 'Bank',
  sync: 'ArrowsClockwise',
  session: 'Key',
  board: 'Kanban',
  card: 'Kanban',
  note: 'Note',
  reminder: 'Bell',
  wallet: 'Wallet',
}

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

function heading(day: string, today: string): string {
  if (day === today) return 'Hoje'
  if (day === addDays(today, -1)) return 'Ontem'
  const [y, m, d] = day.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d, 12))
  const month = dt.toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' })
  return y === Number(today.slice(0, 4)) ? `${d} de ${month}` : capitalize(`${d} de ${month} de ${y}`)
}

export function ActivityView() {
  const { data } = useSnapshot()
  const rev = data?.rev ?? 0
  const today = todayBR()

  const [filter, setFilter] = useState<Filter>('tudo')
  const [query, setQuery] = useState('')
  const [period, setPeriod] = useState<Period>({ from: null, to: null })
  const [page, setPage] = useState(1)
  const listTop = useRef<HTMLDivElement | null>(null)

  // espera parar de digitar antes de perguntar ao servidor
  const [q, setQ] = useState('')
  useEffect(() => {
    const next = query.trim()
    if (next === q) return
    const t = setTimeout(() => {
      setQ(next)
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [query, q])

  const filtering = Boolean(q || period.from || period.to || filter !== 'tudo')
  // o rev na chave faz a página atual se atualizar sozinha quando algo muda (tempo real)
  const { data: res, error, isLoading, mutate } = useSWR(
    ['activity', rev, page, q, period.from, period.to, filter],
    () => api.activity.list({ limit: PAGE, page, q, from: period.from, to: period.to, entities: FILTERS.find((f) => f.value === filter)?.entities }),
    { keepPreviousData: true, revalidateOnFocus: false },
  )
  const entries = useMemo(() => res?.entries ?? [], [res])
  const flash = useFlashIds(useMemo(() => (page === 1 && !filtering ? entries.map((e) => e.id) : []), [entries, page, filtering]))

  const clear = () => {
    setQuery('')
    setFilter('tudo')
    setPeriod({ from: null, to: null })
    setPage(1)
  }

  const groups = useMemo(() => {
    const out: Array<{ day: string; items: ActivityEntry[] }> = []
    for (const e of entries) {
      const day = dayOf(e.at)
      const last = out[out.length - 1]
      if (last && last.day === day) last.items.push(e)
      else out.push({ day, items: [e] })
    }
    return out
  }, [entries])

  if (error && !res) {
    return (
      <PageShell title="Atividade">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar a atividade" text={error.message}>
            <Button onClick={() => void mutate()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }

  return (
    <PageShell title="Atividade">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <MagnifyingGlass size={20} weight="fill" aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-p-ink-2" />
            <Input type="search" aria-label="Buscar na atividade" placeholder="Buscar na atividade" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-10" />
          </div>
          <DateRange
            value={period}
            max={today}
            onChange={(p) => {
              setPeriod(p)
              setPage(1)
            }}
          />
        </div>

        <div role="radiogroup" aria-label="Filtrar por tipo" className="p-rolo flex gap-2 lg:flex-wrap">
          {FILTERS.map((f) => {
            const on = f.value === filter
            return (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setFilter(f.value)
                  setPage(1)
                }}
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

        <div ref={listTop} className="-mt-4 scroll-mt-[72px] lg:scroll-mt-6" aria-hidden />
        {isLoading || !res ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="p-card">
            <EmptyState
              icon="ClockCounterClockwise"
              title={filtering ? 'Nada encontrado' : 'Nada registrado ainda'}
              text={filtering ? 'Mude a busca, as datas ou o tipo.' : 'Tudo o que você fizer no app aparece aqui, com o aparelho e a hora.'}
            >
              {filtering && (
                <Button variant="secondary" onClick={clear}>
                  Limpar filtros
                </Button>
              )}
            </EmptyState>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {groups.map((g) => (
              <section key={g.day} aria-label={heading(g.day, today)} className="overflow-hidden rounded-card bg-p-surface">
                <h2 className="bg-p-surface-2 px-4 py-2 text-sm font-semibold lg:px-5">{heading(g.day, today)}</h2>
                <ul className="p-divide">
                  {g.items.map((e) => (
                    <li key={e.id} className={cn('flex items-center gap-3 px-4 py-3 lg:px-5', flash.has(e.id) && 'p-anim-flash')}>
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center text-p-ink">
                        <Icon name={ICON[e.entity] ?? 'DotsThreeCircle'} size={24} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-base">{coverText(e.summary)}</p>
                        <p className="text-sm text-p-ink-2">
                          {clockTime(e.at)}
                          {e.device ? `, ${e.device}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {res && (
          <Pagination
            page={page}
            pageSize={PAGE}
            total={res.total}
            label="registros"
            onChange={(p) => {
              setPage(p)
              listTop.current?.scrollIntoView({ block: 'start' })
            }}
          />
        )}
      </div>
    </PageShell>
  )
}
