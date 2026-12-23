import { Card } from '@/components/ui/section'
import type { PlanMonth } from '@/lib/domain/plan'
import { shortDate } from '@/lib/client/format'
import { formatBRL } from '@/lib/domain/money'
import { PlanBar } from './plan-bar'
import { MOMENT_LABEL } from './plan-utils'

// Atalho do Início: quanto falta em cada recebimento
export function PlanCard({ view, className }: { view: PlanMonth; className?: string }) {
  return (
    <Card title="Plano do mês" href="/plan" linkLabel="Ver plano" className={className}>
      <ul className="flex flex-col gap-4 pt-1">
        {view.sides
          .filter((s) => s.bills.length > 0)
          .map((s) => (
            <li key={s.moment}>
              <div className="mb-2 flex items-baseline justify-between gap-3 text-base">
                <span className="font-medium">
                  {MOMENT_LABEL[s.moment]}
                  {!s.received && <span className="ml-2 font-normal tabular-nums text-p-ink-2">{shortDate(s.payday)}</span>}
                </span>
                <span className={`tabular-nums ${s.toPay > 0 ? 'font-medium' : 'text-p-in'}`}>{s.toPay > 0 ? `${formatBRL(s.toPay)} a pagar` : 'Tudo pago'}</span>
              </div>
              <PlanBar side={s} view={view} small />
            </li>
          ))}
      </ul>
    </Card>
  )
}
