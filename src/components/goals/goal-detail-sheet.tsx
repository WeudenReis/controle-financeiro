'use client'

import { useMemo, useState } from 'react'
import { Trash } from '@phosphor-icons/react'
import type { Goal, GoalContribution } from '@/types/finance'
import { Badge } from '@/components/ui/badge'
import { Button, IconButton } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Money } from '@/components/ui/money'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { CategoryTile } from '@/components/transactions/tx-parts'
import { fullDate, plural, shortDate } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { diffDays } from '@/lib/domain/dates'
import { formatBRL } from '@/lib/domain/money'
import { GoalBar } from './goal-card'
import { goalFacts, goalState, pctText } from './goal-utils'

interface Props {
  goal: Goal | null
  onClose: () => void
  onSave: (id: string) => void
  onEdit: (id: string) => void
}

const byNewest = (a: GoalContribution, b: GoalContribution) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)

export function GoalDetailSheet({ goal, onClose, onSave, onEdit }: Props) {
  return (
    <Sheet open={!!goal} onClose={onClose} title={goal?.name ?? 'Meta'}>
      {goal && <Body goal={goal} onClose={onClose} onSave={onSave} onEdit={onEdit} />}
    </Sheet>
  )
}

function Body({ goal, onClose, onSave, onEdit }: { goal: Goal; onClose: () => void; onSave: (id: string) => void; onEdit: (id: string) => void }) {
  const { goalProgress, updateGoal, deleteGoal, removeContribution, today } = useSnapshot()
  const p = goalProgress(goal)
  const state = goalState(p)
  const facts = goalFacts(goal, p)
  const history = useMemo(() => [...goal.contributions].sort(byNewest), [goal.contributions])
  const [removing, setRemoving] = useState<GoalContribution | null>(null)
  const [deleting, setDeleting] = useState(false)
  const archived = !!goal.archived_at

  function archive() {
    onClose()
    updateGoal(goal.id, { archived: !archived }).then(
      () => toast.success(archived ? 'Meta desarquivada' : 'Meta arquivada'),
      () => undefined,
    )
  }

  const count = goal.contributions.length
  return (
    <div className="flex flex-col gap-5 pb-2">
      <div className="flex items-center gap-3">
        <CategoryTile icon={goal.icon} size={44} />
        <div className="flex flex-wrap items-center gap-2">
          {state && <Badge tone={state.tone}>{state.label}</Badge>}
          {archived && <Badge>Arquivada</Badge>}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <Money value={p.saved} className="p-money-m" />
          <span className="text-base text-p-ink-2">
            de <Money value={goal.target} />
          </span>
        </p>
        <GoalBar pct={p.pct} label={`${pctText(p)} da meta ${goal.name}`} />
      </div>

      {facts.length > 0 && (
        <ul className="flex flex-col gap-1 text-base text-p-ink-2">
          {facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}

      <Evolution goal={goal} today={today} />

      <div className="grid grid-cols-3 gap-2">
        <Button className="col-span-3" size="lg" onClick={() => onSave(goal.id)}>
          Guardar ou retirar
        </Button>
        <Button variant="secondary" onClick={() => onEdit(goal.id)}>
          Editar
        </Button>
        <Button variant="secondary" onClick={archive}>
          {archived ? 'Desarquivar' : 'Arquivar'}
        </Button>
        <Button variant="secondary" className="border-p-out text-p-out" onClick={() => setDeleting(true)}>
          Apagar
        </Button>
      </div>

      <section aria-labelledby="hist-aportes">
        <h3 id="hist-aportes" className="mb-1 text-lg font-semibold">
          Histórico
        </h3>
        {history.length === 0 ? (
          <p className="py-3 text-base text-p-ink-2">Nada guardado ainda. Use o botão Guardar.</p>
        ) : (
          <ul className="p-divide">
            {history.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <span className="w-14 shrink-0 text-base tabular-nums text-p-ink-2">{shortDate(c.date)}</span>
                <span className="min-w-0 flex-1 text-base">{c.note ? <span className="block truncate">{c.note}</span> : <span className="text-p-ink-2">{c.amount < 0 ? 'Retirada' : 'Aporte'}</span>}</span>
                <Money value={Math.abs(c.amount)} tone={c.amount < 0 ? 'out' : 'in'} signed className="shrink-0 text-base font-medium" />
                <IconButton aria-label={`Apagar ${c.amount < 0 ? 'retirada' : 'aporte'} de ${formatBRL(Math.abs(c.amount))} em ${fullDate(c.date)}`} size="sm" onClick={() => setRemoving(c)} className="-mr-2 h-11 w-11">
                  <Trash size={20} aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={!!removing}
        title={removing && removing.amount < 0 ? 'Apagar esta retirada?' : 'Apagar este aporte?'}
        message={removing ? `${formatBRL(Math.abs(removing.amount))} de ${fullDate(removing.date)} sai do histórico e o valor guardado da meta muda.` : undefined}
        confirmLabel="Apagar"
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const c = removing
          setRemoving(null)
          if (!c) return
          removeContribution(goal.id, c.id).then(
            () => toast.success('Aporte apagado'),
            () => undefined,
          )
        }}
      />
      <ConfirmDialog
        open={deleting}
        title={`Apagar a meta ${goal.name}?`}
        message={count > 0 ? `${count} ${plural(count, 'aporte', 'aportes')} (${formatBRL(p.saved)} guardados) também ${plural(count, 'some', 'somem')}. Isso não pode ser desfeito.` : 'Isso não pode ser desfeito.'}
        confirmLabel="Apagar meta"
        onClose={() => setDeleting(false)}
        onConfirm={() => {
          setDeleting(false)
          onClose()
          deleteGoal(goal.id).then(
            () => toast.success('Meta apagada'),
            () => undefined,
          )
        }}
      />
    </div>
  )
}

// Acumulado ao longo do tempo: uma linha só, de 0 até a meta no eixo vertical, com a meta pontilhada.
function Evolution({ goal, today }: { goal: Goal; today: string }) {
  const points = useMemo(() => {
    const sorted = [...goal.contributions].sort((a, b) => a.date.localeCompare(b.date))
    const byDay = new Map<string, number>()
    let sum = 0
    for (const c of sorted) {
      sum += c.amount
      byDay.set(c.date, Math.max(0, Math.round(sum * 100) / 100))
    }
    const list = Array.from(byDay.entries()).map(([date, value]) => ({ date, value }))
    if (list.length > 0 && list[list.length - 1].date < today) list.push({ date: today, value: list[list.length - 1].value })
    return list
  }, [goal.contributions, today])

  if (points.length < 2) return null
  const W = 320
  const H = 88
  const padX = 6
  const padY = 8
  const first = points[0].date
  const span = Math.max(1, diffDays(first, points[points.length - 1].date))
  const top = Math.max(goal.target, ...points.map((p) => p.value))
  const x = (d: string) => padX + (diffDays(first, d) / span) * (W - padX * 2)
  const y = (v: number) => H - padY - (v / top) * (H - padY * 2)
  const line = points.map((p) => `${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const last = points[points.length - 1]
  return (
    <section aria-labelledby="evolucao" className="flex flex-col gap-2">
      <h3 id="evolucao" className="text-lg font-semibold">
        Evolução
      </h3>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Valor guardado de ${shortDate(first)} até hoje, chegando a ${formatBRL(last.value)} de ${formatBRL(goal.target)}`}>
        <line x1={padX} x2={W - padX} y1={y(goal.target)} y2={y(goal.target)} stroke="var(--p-field-line)" strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1={padX} x2={W - padX} y1={H - padY} y2={H - padY} stroke="var(--p-line)" strokeWidth="1" />
        <polyline points={line} fill="none" stroke="var(--p-brand)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(last.date)} cy={y(last.value)} r="4.5" fill="var(--p-accent)" stroke="var(--p-brand)" strokeWidth="2" />
      </svg>
      <div className="flex justify-between text-sm text-p-ink-2">
        <span>{shortDate(first)}</span>
        <span>Linha pontilhada: a meta</span>
        <span>Hoje</span>
      </div>
    </section>
  )
}
