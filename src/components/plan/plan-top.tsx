import { CheckCircle, PiggyBank } from '@phosphor-icons/react/dist/ssr'
import { BigMoney, Money } from '@/components/ui/money'
import type { PlanMonth } from '@/lib/domain/plan'
import { formatBRL } from '@/lib/domain/money'

// O mês em uma olhada, na capa: o que falta pagar, o que sobra e quanto guardar.
export function PlanTop({ view }: { view: PlanMonth }) {
  const done = view.save > 0 && view.saved >= view.save
  const paidAll = view.billsCount > 0 && view.billsPaid === view.billsCount
  return (
    <section aria-label="Resumo do plano" className="grid grid-cols-2 gap-x-4 lg:grid-cols-3 lg:gap-x-12">
      <div className="min-w-0">
        <p className="text-base text-p-ink-2">Falta pagar</p>
        <BigMoney value={view.toPay} className="p-money-xl mt-1 block" />
        <p className="mt-1 text-sm text-p-ink-2">{paidAll ? 'Tudo pago' : `${view.billsPaid} de ${view.billsCount} contas pagas`}</p>
      </div>
      <div className="min-w-0">
        <p className="text-base text-p-ink-2">{view.left < 0 ? 'Falta no mês' : 'Sobra no mês'}</p>
        <BigMoney value={Math.abs(view.left)} className={`p-money-xl mt-1 block ${view.left < 0 ? 'text-p-warn' : 'text-p-accent'}`} />
      </div>
      <div className="col-span-2 mt-4 flex items-center justify-between gap-3 border-t border-p-line pt-3 lg:col-span-1 lg:mt-0 lg:block lg:border-0 lg:pt-0">
        <p className="flex min-w-0 items-center gap-2 text-base text-p-ink-2">
          {done ? <CheckCircle size={20} weight="fill" className="shrink-0 text-p-in" aria-hidden /> : <PiggyBank size={20} weight="fill" className="shrink-0 text-p-accent" aria-hidden />}
          {view.save === 0 ? 'Neste mês não dá para guardar' : done ? 'Guardado na comissão' : 'Guarde na comissão'}
        </p>
        {view.save > 0 && (
          <div className="shrink-0 text-right lg:mt-1 lg:text-left">
            <Money value={done ? view.saved : view.save} className="p-money-s block lg:hidden" />
            <BigMoney value={done ? view.saved : view.save} className="p-money-xl hidden lg:block" />
            {!done && view.saved > 0 && <span className="mt-1 block text-sm text-p-ink-2">Já foram {formatBRL(view.saved)}</span>}
            {!done && view.owed > 0 && <span className="mt-1 block text-sm text-p-ink-2">{formatBRL(view.owed)} devolvem o que saiu do cofre</span>}
          </div>
        )}
      </div>
    </section>
  )
}
