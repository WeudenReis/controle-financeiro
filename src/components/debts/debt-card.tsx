'use client'

import type { Debt } from '@/types/finance'
import { GoalBar } from '@/components/goals/goal-card'
import { monthYear } from '@/components/goals/goal-utils'
import { Button } from '@/components/ui/button'
import { Money } from '@/components/ui/money'
import { isSaving } from '@/lib/client/use-snapshot'
import { debtProgress } from '@/lib/domain/debts'
import { formatBRL } from '@/lib/domain/money'

// Quanto falta, quanto já foi pago e quando acaba. Usado no cartão e no detalhe.
export function DebtNumbers({ debt, today }: { debt: Debt; today: string }) {
  const p = debtProgress(debt, today)
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="text-base text-p-ink-2">Falta pagar</dt>
          <dd>
            <Money value={p.remaining} className="p-money-s" />
          </dd>
        </div>
        <div>
          <dt className="text-base text-p-ink-2">Já pago</dt>
          <dd>
            <Money value={p.paid} className="p-money-s" />
          </dd>
        </div>
      </dl>
      <GoalBar pct={p.pct} label={`${Math.round(p.pct)}% da dívida ${debt.name} paga`} />
      <p className="text-base text-p-ink-2">
        Total de {formatBRL(debt.total)}
        {p.endMonth && debt.monthly && `. Pagando ${formatBRL(debt.monthly)} por mês, termina em ${monthYear(p.endMonth)}`}
      </p>
    </div>
  )
}

interface Props {
  debt: Debt
  today: string
  onOpen: (id: string) => void
  onPay: (id: string) => void
  // chegou agora de outro aparelho
  flash?: boolean
}

export function DebtCard({ debt, today, onOpen, onPay, flash }: Props) {
  return (
    <article className={`p-card relative flex flex-col gap-4 p-4 lg:p-5 ${flash ? 'p-anim-flash' : ''}`}>
      <h2 className="text-lg font-semibold">
        {/* o nome é o botão do cartão inteiro; Registrar pagamento fica por cima */}
        <button type="button" disabled={isSaving(debt.id)} onClick={() => onOpen(debt.id)} className="w-full truncate text-left after:absolute after:inset-0 after:rounded-card focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-p-brand">
          {debt.name}
        </button>
      </h2>
      <DebtNumbers debt={debt} today={today} />
      <Button block disabled={isSaving(debt.id)} onClick={() => onPay(debt.id)} className="relative z-10 mt-auto">
        Registrar pagamento
      </Button>
    </article>
  )
}
