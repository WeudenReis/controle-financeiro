import { Bank, PiggyBank } from '@phosphor-icons/react/dist/ssr'
import { BigMoney, Money } from '@/components/ui/money'
import { fromCents, toCents } from '@/lib/domain/money'
import { moneySides, type MoneyPlace } from '@/lib/domain/wallets'
import { cn } from '@/lib/utils'

// Em cima, os dois números que importam: o guardado e o que está na conta para usar.
// Embaixo, o que fica fora dos dois (carteira), a fatura que ainda vai sair e o total.
// `vault` = a linha do cofre, embaixo do guardado. `planned` = a fatura é uma conta do plano, e quem avisa do que falta é o
// "Para gastar hoje".
export function MoneyPlaces({ places, total, invoices, vault, planned = false }: { places: MoneyPlace[]; total: number; invoices: number; vault?: React.ReactNode; planned?: boolean }) {
  const { saved, account, wallets } = moneySides(places)
  const missing = fromCents(toCents(invoices) - toCents(account.total))
  const rest = [
    ...wallets.map((w) => ({ id: w.id, label: w.label, amount: w.amount })),
    ...(invoices > 0 ? [{ id: 'fatura', label: 'Fatura aberta', amount: invoices }] : []),
    { id: 'total', label: invoices > 0 ? 'Tudo, sem a fatura' : 'Tudo junto', amount: total },
  ]
  return (
    <div>
      <div className="grid grid-cols-2 gap-4 lg:gap-8">
        <Side icon={PiggyBank} label="Guardado" side={saved}>
          {vault}
        </Side>
        <Side icon={Bank} label="Na conta" side={account} />
      </div>
      <dl className="mt-5 flex flex-wrap gap-x-7 gap-y-3 border-t border-p-line pt-4 lg:mt-7 lg:gap-x-10 lg:pt-5">
        {rest.map((r) => (
          <div key={r.id} className="min-w-0">
            <dt className="truncate text-sm text-p-ink-2">{r.label}</dt>
            <dd>
              <Money value={r.amount} tone={r.amount < 0 ? 'out' : 'none'} className="text-base font-medium lg:text-lg" />
            </dd>
          </div>
        ))}
      </dl>
      {missing > 0 && !planned && (
        <p className="mt-3 text-base text-p-warn">
          Faltam <Money value={missing} /> na conta para a fatura
        </p>
      )}
    </div>
  )
}

interface SideProps {
  icon: typeof Bank
  label: string
  side: { total: number; places: MoneyPlace[] }
  children?: React.ReactNode
}

function Side({ icon: Glyph, label, side, children }: SideProps) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-2 text-base text-p-ink-2">
        <Glyph size={20} weight="fill" aria-hidden className="shrink-0 text-p-accent" />
        {label}
      </p>
      <BigMoney value={side.total} className={cn('p-money-xl mt-1.5 block', side.total < 0 && 'text-p-out')} />
      {/* um lugar só: basta o nome; vários: cada um com o seu valor */}
      <div className="mt-1.5 flex flex-col gap-0.5 text-sm text-p-ink-2">
        {side.places.map((p) => (
          <p key={p.id} className="flex max-w-[220px] justify-between gap-x-3">
            <span className="min-w-0 truncate">{p.label}</span>
            {side.places.length > 1 && <Money value={p.amount} tone={p.amount < 0 ? 'out' : 'none'} />}
          </p>
        ))}
      </div>
      {children}
    </div>
  )
}
