'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { CaretDown, CheckCircle, Plus, Warning } from '@phosphor-icons/react'
import type { Goal } from '@/types/finance'
import { ContributionSheet } from '@/components/goals/contribution-sheet'
import { GoalCard } from '@/components/goals/goal-card'
import { GoalDetailSheet } from '@/components/goals/goal-detail-sheet'
import { GoalFormSheet } from '@/components/goals/goal-form-sheet'
import { SUGGESTIONS, goalState } from '@/components/goals/goal-utils'
import { CategoryTile } from '@/components/transactions/tx-parts'
import { PageShell } from '@/components/layout/page-shell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Icon } from '@/components/ui/icon'
import { BigMoney, Money } from '@/components/ui/money'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { useFlashIds } from '@/lib/client/use-flash'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { goalsPlan } from '@/lib/domain/goals'
import { formatBRL, fromCents, toCents } from '@/lib/domain/money'
import { cn } from '@/lib/utils'

const sumOf = (list: number[]) => fromCents(list.reduce((s, v) => s + toCents(v), 0))

type Form = { goalId: string | null; preset: { name: string; icon: string } | null }

export function GoalsView() {
  const { data, error, isLoading, goalProgress, capacity, today, updateGoal } = useSnapshot()
  const router = useRouter()
  const params = useSearchParams()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [saveId, setSaveId] = useState<string | null>(null)
  const [closedOpen, setClosedOpen] = useState(false)

  // /goals?m=<id> (vindo do Início) abre o detalhe da meta e limpa o endereço
  const wanted = params.get('m')
  useEffect(() => {
    if (!wanted || !data) return
    if (data.goals.some((g) => g.id === wanted)) setDetailId(wanted)
    router.replace('/goals', { scroll: false })
  }, [wanted, data, router])

  const goals = useMemo(() => data?.goals ?? [], [data])
  const { active, closed } = useMemo(() => {
    const a: Goal[] = []
    const c: Goal[] = []
    for (const g of goals) (g.archived_at || goalProgress(g).done ? c : a).push(g)
    a.sort((x, y) => (x.deadline ?? '9999').localeCompare(y.deadline ?? '9999') || x.created_at.localeCompare(y.created_at))
    return { active: a, closed: c }
  }, [goals, goalProgress])
  const plan = useMemo(() => goalsPlan(goals, capacity, today), [goals, capacity, today])
  const flash = useFlashIds(useMemo(() => goals.map((g) => g.id), [goals]))

  const detail = goals.find((g) => g.id === detailId) ?? null
  const saving = goals.find((g) => g.id === saveId) ?? null
  const editing = form?.goalId ? (goals.find((g) => g.id === form.goalId) ?? null) : null
  const newGoal = (preset: Form['preset'] = null) => setForm({ goalId: null, preset })

  const newButton = (
    <Button onClick={() => newGoal()}>
      <Plus size={18} weight="bold" aria-hidden />
      Nova meta
    </Button>
  )

  if (error && !data) {
    return (
      <PageShell title="Metas">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar suas metas" text={error.message}>
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }

  if (isLoading || !data) {
    return (
      <PageShell title="Metas" cover={<div className="h-[200px] lg:h-[122px]" aria-hidden />}>
        <div className="flex flex-col gap-4 lg:gap-6" aria-busy="true" aria-label="Carregando">
          <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
            <Skeleton className="h-72" />
            <Skeleton className="h-72" />
          </div>
        </div>
      </PageShell>
    )
  }

  const showPlan = plan.totalRequiredPerMonth > 0 && plan.capacity > 0

  return (
    <PageShell
      title="Metas"
      action={goals.length > 0 ? newButton : undefined}
      actionOnMobile="barra"
      cover={
        active.length > 0 ? (
          <section aria-label="Resumo das metas" className="flex flex-col gap-4 pt-2 lg:flex-row lg:items-end lg:gap-16 lg:pt-0">
            <div className="shrink-0">
              <p className="text-base text-p-ink-2">Guardado para as metas</p>
              <BigMoney value={sumOf(active.map((g) => goalProgress(g).saved))} className="p-money-xl mt-1 block" />
              <p className="mt-1 text-base text-p-ink-2">de {formatBRL(sumOf(active.map((g) => g.target)))}</p>
            </div>
            {showPlan && (
              <div className="border-t border-p-line pt-3 text-base text-p-ink-2 lg:border-0 lg:pt-0">
                <p>
                  Elas pedem <strong className="whitespace-nowrap font-semibold tabular-nums text-p-ink">{formatBRL(plan.totalRequiredPerMonth)}</strong> por mês, e sobram em média{' '}
                  <strong className="whitespace-nowrap font-semibold tabular-nums text-p-ink">{formatBRL(plan.capacity)}</strong>.
                </p>
                <p className={cn('mt-1 flex items-start gap-2 font-medium', plan.feasible ? 'text-p-in' : 'text-p-warn')}>
                  {plan.feasible ? <CheckCircle size={20} weight="fill" aria-hidden className="mt-0.5 shrink-0" /> : <Warning size={20} weight="fill" aria-hidden className="mt-0.5 shrink-0" />}
                  {plan.feasible ? 'O que sobra cobre todas' : `Faltam ${formatBRL(plan.gap)} por mês para cumprir todos os prazos`}
                </p>
              </div>
            )}
          </section>
        ) : undefined
      }
    >
      {goals.length === 0 ? (
        <div className="p-card">
          <EmptyState icon="Target" title="Nenhuma meta ainda" text="Escolha uma sugestão para começar ou crie a sua.">
            {SUGGESTIONS.map((s) => (
              <Button key={s.name} variant="secondary" onClick={() => newGoal(s)}>
                <Icon name={s.icon} size={18} />
                {s.name}
              </Button>
            ))}
            <Button onClick={() => newGoal()}>Criar outra</Button>
          </EmptyState>
        </div>
      ) : (
        <div className="flex flex-col gap-4 lg:gap-6">
          {active.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
              {active.map((g) => (
                <GoalCard key={g.id} goal={g} progress={goalProgress(g)} flash={flash.has(g.id)} onOpen={setDetailId} onSave={setSaveId} />
              ))}
            </div>
          ) : (
            <div className="p-card">
              <EmptyState icon="Target" title="Nenhuma meta em andamento" text="Crie uma nova meta ou desarquive uma antiga.">
                <Button onClick={() => newGoal()}>Nova meta</Button>
              </EmptyState>
            </div>
          )}

          {closed.length > 0 && (
            <section className="p-card">
              <h2>
                <button
                  type="button"
                  aria-expanded={closedOpen}
                  aria-controls="metas-encerradas"
                  onClick={() => setClosedOpen((v) => !v)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 text-left text-xl font-semibold lg:px-5"
                >
                  <span>
                    Concluídas e arquivadas <span className="text-p-ink-2">({closed.length})</span>
                  </span>
                  <CaretDown size={20} weight="bold" aria-hidden className={cn('shrink-0 transition-transform', closedOpen && 'rotate-180')} />
                </button>
              </h2>
              {closedOpen && (
                <ul id="metas-encerradas" className="p-divide border-t border-p-line px-4 lg:px-5">
                  {closed.map((g) => {
                    const p = goalProgress(g)
                    const state = goalState(p)
                    return (
                      <li key={g.id} className="flex flex-wrap items-center gap-3 py-3">
                        <CategoryTile icon={g.icon} size={40} />
                        <button type="button" onClick={() => setDetailId(g.id)} className="min-w-0 flex-1 text-left">
                          <span className="block truncate text-base font-medium">{g.name}</span>
                          <span className="block text-sm text-p-ink-2">
                            <Money value={p.saved} /> de <Money value={g.target} />
                          </span>
                        </button>
                        <span className="flex items-center gap-2">
                          {g.archived_at ? <Badge>Arquivada</Badge> : state && <Badge tone={state.tone}>{state.label}</Badge>}
                          {g.archived_at && (
                            <Button
                              variant="secondary"
                              onClick={() =>
                                updateGoal(g.id, { archived: false }).then(
                                  () => toast.success('Meta desarquivada'),
                                  () => undefined,
                                )
                              }
                            >
                              Desarquivar
                            </Button>
                          )}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      <GoalDetailSheet
        goal={detail}
        onClose={() => setDetailId(null)}
        onSave={setSaveId}
        onEdit={(id) => setForm({ goalId: id, preset: null })}
      />
      <GoalFormSheet open={form !== null} goal={editing} preset={form?.preset} stacked={!!detail} onClose={() => setForm(null)} />
      <ContributionSheet open={!!saving} goal={saving} stacked={!!detail} onClose={() => setSaveId(null)} />
    </PageShell>
  )
}
