import { CheckCircle, PiggyBank } from '@phosphor-icons/react/dist/ssr'
import { Money } from '@/components/ui/money'
import type { PlanMonth } from '@/lib/domain/plan'
import { formatBRL } from '@/lib/domain/money'

// O mês em uma olhada: o que falta pagar, o que sobra e quanto guardar.
export function PlanTop({ view }: { view: PlanMonth }) {
  const done = view.save > 0 && view.saved >= view.save
  const paidAll = view.billsCount > 0 && view.billsPaid === view.billsCount
  return (
    <section aria-label="Resumo do plano" className="rounded-card border border-p-side-line bg-p-side-2 text-p-side-ink lg:grid lg:grid-cols-[2fr_1fr]">
      <div className="grid grid-cols-2 divide-x divide-p-side-line p-4 lg:p-6">
        <div className="min-w-0 pr-4 lg:pr-6">
          <p className="text-base text-p-side-ink-2">Falta pagar</p>
          <Money value={view.toPay} className="p-money-m mt-1 block" />
          <p className="mt-1 text-sm text-p-side-ink-2">{paidAll ? 'Tudo pago' : `${view.billsPaid} de ${view.billsCount} contas pagas`}</p>
        </div>
        <div className="min-w-0 pl-4 lg:pl-6">
          <p className="text-base text-p-side-ink-2">{view.left < 0 ? 'Falta no mês' : 'Sobra no mês'}</p>
          <Money value={Math.abs(view.left)} className={`p-money-m mt-1 block ${view.left < 0 ? 'text-p-side-warn' : 'text-p-side-active'}`} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-p-side-line px-4 py-3 lg:my-6 lg:flex-col lg:items-start lg:justify-start lg:gap-1 lg:border-l lg:border-t-0 lg:px-6 lg:py-0">
        <p className="flex min-w-0 items-center gap-3 text-base lg:gap-2">
          {done ? <CheckCircle size={22} weight="fill" className="shrink-0 text-p-side-in" aria-hidden /> : <PiggyBank size={22} weight="fill" className="shrink-0 text-p-side-active" aria-hidden />}
          {view.save === 0 ? 'Neste mês não dá para guardar' : done ? 'Guardado na comissão' : 'Guarde na comissão'}
        </p>
        {view.save > 0 && (
          <div className="shrink-0 text-right lg:text-left">
            <Money value={done ? view.saved : view.save} className="p-money-s block lg:text-[40px]" />
            {!done && view.saved > 0 && <span className="mt-1 block text-sm text-p-side-ink-2">Já foram {formatBRL(view.saved)}</span>}
          </div>
        )}
      </div>
    </section>
  )
}
