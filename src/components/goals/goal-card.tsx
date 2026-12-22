'use client'

import type { Goal } from '@/types/finance'
import type { GoalProgress } from '@/lib/domain/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Money } from '@/components/ui/money'
import { CategoryTile } from '@/components/transactions/tx-parts'
import { isSaving } from '@/lib/client/use-snapshot'
import { goalFacts, goalState, pctText } from './goal-utils'

// Barra de progresso em champagne (só preenchimento, nunca texto sobre ela)
export function GoalBar({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-3 flex-1 overflow-hidden rounded-pill bg-p-surface-2" role="img" aria-label={label}>
        <div className="h-full rounded-pill bg-p-accent" style={{ width: `${Math.max(pct > 0 ? 2 : 0, Math.min(100, pct))}%` }} />
      </div>
      <span className="w-11 shrink-0 text-right text-base font-semibold">{Math.round(pct)}%</span>
    </div>
  )
}

interface GoalCardProps {
  goal: Goal
  progress: GoalProgress
  onOpen: (id: string) => void
  onSave: (id: string) => void
  // linha que acabou de chegar de outro aparelho
  flash?: boolean
}

export function GoalCard({ goal, progress, onOpen, onSave, flash }: GoalCardProps) {
  const state = goalState(progress)
  const facts = goalFacts(goal, progress)
  return (
    <article className={`p-card relative flex flex-col gap-4 p-4 lg:p-5 ${flash ? 'p-anim-flash' : ''}`}>
      <div className="flex items-start gap-3">
        <CategoryTile icon={goal.icon} size={44} />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <h3 className="w-full text-lg font-semibold">
            {/* o nome é o botão do cartão inteiro (cobre o cartão com ::after); o botão Guardar fica por cima */}
            <button type="button" disabled={isSaving(goal.id)} onClick={() => onOpen(goal.id)} className="w-full truncate text-left after:absolute after:inset-0 after:rounded-card focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-p-brand">
              {goal.name}
            </button>
          </h3>
          {state && <Badge tone={state.tone}>{state.label}</Badge>}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <Money value={progress.saved} className="p-money-s" />
          <span className="text-base text-p-ink-2">
            de <Money value={goal.target} />
          </span>
        </p>
        <GoalBar pct={progress.pct} label={`${pctText(progress)} da meta ${goal.name}`} />
      </div>

      {facts.length > 0 && (
        <ul className="flex flex-col gap-1 text-base text-p-ink-2">
          {facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}

      <Button block disabled={isSaving(goal.id)} onClick={() => onSave(goal.id)} className="relative z-10 mt-auto">
        Guardar
      </Button>
    </article>
  )
}
