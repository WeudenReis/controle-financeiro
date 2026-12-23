import { CaretRight, CheckCircle } from '@phosphor-icons/react/dist/ssr'
import { BigMoney } from '@/components/ui/money'
import type { PlanMonth } from '@/lib/domain/plan'
import { savingStatus } from './plan-utils'

// O mês em uma olhada, na capa: quanto guardar e quanto falta pagar. O número de guardar é sempre o que o
// plano pede; o que já foi guardado vai na linha de baixo.
export function PlanTop({ view, today, onSaving }: { view: PlanMonth; today: string; onSaving: () => void }) {
  const { state, text } = savingStatus(view, today)
  const paidAll = view.billsCount > 0 && view.billsPaid === view.billsCount
  return (
    <section aria-label="Resumo do plano" className="lg:grid lg:grid-cols-3 lg:gap-x-12">
      <button type="button" onClick={onSaving} aria-haspopup="dialog" className="-m-2 block rounded-ctl p-2 text-left">
        <span className="flex items-center gap-1.5 text-base text-p-ink-2">
          Guardar na caixinha
          <CaretRight size={16} weight="bold" aria-hidden />
        </span>
        <BigMoney value={view.save} className="p-money-xl mt-1 block text-p-accent" />
        <span className="mt-1 flex items-center gap-1.5 text-sm text-p-ink-2">
          {state === 'feito' && <CheckCircle size={18} weight="fill" className="shrink-0 text-p-in" aria-hidden />}
          {text}
        </span>
      </button>
      <div className="mt-4 grid grid-cols-[1fr_auto] items-center gap-x-3 border-t border-p-line pt-3 lg:mt-0 lg:block lg:border-0 lg:pt-0">
        <p className="text-base text-p-ink-2">Falta pagar</p>
        <BigMoney value={view.toPay} className="p-money-m row-span-2 lg:mt-1 lg:block lg:text-[64px]" />
        <p className="text-sm text-p-ink-2 lg:mt-1">{paidAll ? 'Tudo pago' : `${view.billsPaid} de ${view.billsCount} contas pagas`}</p>
      </div>
    </section>
  )
}
