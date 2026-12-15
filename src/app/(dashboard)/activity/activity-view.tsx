'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import type { ActivityEntity, ActivityEntry } from '@/types/finance'
import { PageShell } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Icon } from '@/components/ui/icon'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/client/api'
import { capitalize } from '@/lib/client/format'
import { clockTime } from '@/lib/client/relative-time'
import { useFlashIds } from '@/lib/client/use-flash'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { addDays, todayBR } from '@/lib/domain/dates'
import { cn } from '@/lib/utils'

const PAGE = 50

type Filter = 'tudo' | 'lancamentos' | 'metas' | 'bancos' | 'quadro' | 'acesso' | 'ajustes'

const FILTERS: Array<{ value: Filter; label: string; entities: ActivityEntity[] }> = [
  { value: 'tudo', label: 'Tudo', entities: [] },
  { value: 'lancamentos', label: 'Lançamentos', entities: ['transaction'] },
  { value: 'metas', label: 'Metas', entities: ['goal'] },
  { value: 'bancos', label: 'Bancos', entities: ['bank', 'sync', 'wallet'] },
  { value: 'quadro', label: 'Quadro', entities: ['board', 'card'] },
  { value: 'acesso', label: 'Acesso', entities: ['session'] },
  { value: 'ajustes', label: 'Ajustes', entities: ['settings', 'category', 'budget', 'rule', 'recurrence'] },
]

const ICON: Record<ActivityEntity, string> = {
  transaction: 'Receipt',
  category: 'Tag',
  rule: 'Repeat',
  recurrence: 'Repeat',
  goal: 'Target',
  budget: 'Percent',
  settings: 'GearSix',
  bank: 'Bank',
  sync: 'ArrowsClockwise',
  session: 'Key',
  board: 'Kanban',
  card: 'Kanban',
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

  // primeira página: recarrega sozinha quando o rev do snapshot muda (tempo real)
  const { data: head, error, isLoading, mutate } = useSWR(['activity', rev], () => api.activity.list({ limit: PAGE }), {
    keepPreviousData: true,
    revalidateOnFocus: false,
  })
  const [older, setOlder] = useState<ActivityEntry[]>([])
  const [exhausted, setExhausted] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [filter, setFilter] = useState<Filter>('tudo')

  const entries = useMemo(() => {
    const seen = new Set<string>()
    const out: ActivityEntry[] = []
    for (const e of [...(head?.entries ?? []), ...older]) {
      if (seen.has(e.id)) continue
      seen.add(e.id)
      out.push(e)
    }
    return out.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
  }, [head, older])

  const flash = useFlashIds(useMemo(() => (head?.entries ?? []).map((e) => e.id), [head]))
  const hasMore = !exhausted && (head ? head.entries.length >= PAGE || older.length > 0 : false)

  const loadMore = useCallback(async () => {
    const last = entries[entries.length - 1]
    if (!last || loadingMore) return
    setLoadingMore(true)
    try {
      const r = await api.activity.list({ limit: PAGE, before: last.at })
      setOlder((prev) => [...prev, ...r.entries])
      if (r.entries.length < PAGE) setExhausted(true)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível carregar mais.')
    } finally {
      setLoadingMore(false)
    }
  }, [entries, loadingMore])

  // carrega sozinho ao chegar no fim da lista
  const sentinel = useRef<HTMLDivElement | null>(null)
  const loadRef = useRef(loadMore)
  loadRef.current = loadMore
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasMore || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((items) => {
      if (items.some((i) => i.isIntersecting)) void loadRef.current()
    }, { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, entries.length])

  const today = todayBR()
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.value === filter)
    return !f || f.entities.length === 0 ? entries : entries.filter((e) => f.entities.includes(e.entity))
  }, [entries, filter])

  const groups = useMemo(() => {
    const out: Array<{ day: string; items: ActivityEntry[] }> = []
    for (const e of shown) {
      const day = dayOf(e.at)
      const last = out[out.length - 1]
      if (last && last.day === day) last.items.push(e)
      else out.push({ day, items: [e] })
    }
    return out
  }, [shown])

  if (error && !head) {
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
      <div className="flex flex-col gap-4 max-lg:mt-4">
        <div role="radiogroup" aria-label="Filtrar por tipo" className="flex flex-wrap gap-2">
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

        {isLoading || !head ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="p-card">
            <EmptyState
              icon="ClockCounterClockwise"
              title={entries.length === 0 ? 'Nada registrado ainda' : 'Nada deste tipo por enquanto'}
              text={entries.length === 0 ? 'Tudo o que você fizer no app aparece aqui, com o aparelho e a hora.' : 'Não há entradas deste tipo entre as já carregadas.'}
            >
              {entries.length > 0 && filter !== 'tudo' && (
                <Button variant="secondary" onClick={() => setFilter('tudo')}>
                  Ver tudo
                </Button>
              )}
              {entries.length > 0 && hasMore && <Button variant="secondary" onClick={() => void loadMore()} loading={loadingMore}>Carregar mais</Button>}
            </EmptyState>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {groups.map((g) => (
              <section key={g.day} aria-label={heading(g.day, today)} className="overflow-hidden rounded-card border border-p-line bg-p-surface">
                <h2 className="bg-p-surface-2 px-4 py-2 text-sm font-semibold lg:px-5">{heading(g.day, today)}</h2>
                <ul className="p-divide">
                  {g.items.map((e) => (
                    <li key={e.id} className={cn('flex items-center gap-3 px-4 py-3 lg:px-5', flash.has(e.id) && 'p-anim-flash')}>
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ctl bg-p-surface-2 text-p-ink">
                        <Icon name={ICON[e.entity] ?? 'DotsThreeCircle'} size={20} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-base">{e.summary}</p>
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

        {head && groups.length > 0 && hasMore && (
          <div ref={sentinel} className="flex justify-center py-2">
            <Button variant="secondary" onClick={() => void loadMore()} loading={loadingMore}>
              Carregar mais
            </Button>
          </div>
        )}
      </div>
    </PageShell>
  )
}
