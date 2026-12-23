import { BigMoney, Money } from '@/components/ui/money'
import { Sheet } from '@/components/ui/sheet'
import { SumRow } from '@/components/ui/sum-row'
import { monthName } from '@/lib/client/format'
import { fromCents, toCents } from '@/lib/domain/money'
import type { PlanMonth, PlanSide } from '@/lib/domain/plan'
import { savingStatus, waitsCommission } from './plan-utils'

export function SaveSheet({ view, today, open, onClose }: { view: PlanMonth; today: string; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={`Guardar em ${monthName(view.month)}`}>
      <Body view={view} today={today} />
    </Sheet>
  )
}

// De onde sai o valor de guardar, linha por linha
function Body({ view, today }: { view: PlanMonth; today: string }) {
  const sum = (f: (s: PlanSide) => number) => fromCents(view.sides.reduce((t, s) => t + toCents(f(s)), 0))
  const spend = sum((s) => s.reserve)
  const extra = Math.max(0, toCents(view.saved) - toCents(view.save))
  return (
    <div className="flex flex-col gap-4 pb-2">
      <div>
        <BigMoney value={view.save} className="p-money-l block" />
        <p className="mt-1 text-base text-p-ink-2">{savingStatus(view, today).text}</p>
      </div>
      <dl className="p-divide">
        <SumRow label="Entra no mês" value={sum((s) => s.income)} />
        <SumRow label="Contas" value={fromCents(toCents(sum((s) => s.paid)) + toCents(view.toPay))} minus />
        {spend > 0 && <SumRow label="Dia a dia" value={spend} minus />}
        <SumRow label={view.left < 0 ? 'Falta no mês' : 'Sobra'} value={Math.abs(view.left)} strong />
        {view.save > 0 && <SumRow label="Guardar" value={fromCents(toCents(view.save) - toCents(view.owed))} minus />}
        {view.owed > 0 && <SumRow label="Devolver o que saiu do cofre" value={view.owed} minus />}
        {view.save > 0 && extra === 0 && <SumRow label={view.past ? 'Ficaria na conta' : 'Fica na conta'} value={fromCents(toCents(view.left) - toCents(view.save))} strong />}
      </dl>
      {extra > 0 && view.save > 0 && (
        <p className="text-base">
          Você guardou <Money value={fromCents(extra)} className="font-medium" /> a mais do que o plano pedia.
        </p>
      )}
      <p className="text-base">
        {view.save > 0
          ? `O plano guarda uns 80% do que sobra. O resto fica na conta para imprevisto.${waitsCommission(view) ? ' Guarde uma vez só, depois da comissão: até lá, o que sobrar do 5º dia útil fica na conta.' : ''}`
          : view.left < 0
            ? 'As contas passam do que entra neste mês.'
            : 'O que sobra é pouco: deixe na conta para imprevisto.'}
      </p>
    </div>
  )
}
