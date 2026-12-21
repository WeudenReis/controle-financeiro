import { Bank, CreditCard, PiggyBank, Wallet } from '@phosphor-icons/react/dist/ssr'
import { Money } from '@/components/ui/money'
import { fromCents, toCents } from '@/lib/domain/money'
import { moneySides, type MoneyPlace } from '@/lib/domain/wallets'

// Em cima, os dois números que importam: o guardado e o que está na conta para usar.
// Embaixo, o que fica fora dos dois (carteira), a fatura que ainda vai sair e o total.
export function MoneyPlaces({ places, total, invoices }: { places: MoneyPlace[]; total: number; invoices: number }) {
  const { saved, account, wallets } = moneySides(places)
  const missing = fromCents(toCents(invoices) - toCents(account.total))
  return (
    <>
      <div className="grid grid-cols-2 divide-x divide-p-line">
        <Side icon={PiggyBank} label="Guardado" side={saved} className="pr-4 lg:pr-6" />
        <Side icon={Bank} label="Na conta" side={account} className="pl-4 lg:pl-6" />
      </div>
      <ul className="mt-4 flex flex-col gap-3 border-t border-p-line pt-4 text-base">
        {wallets.map((w) => (
          <li key={w.id} className="flex items-center gap-3">
            <Wallet size={24} weight="fill" aria-hidden className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">{w.label}</span>
            <Money value={w.amount} tone={w.amount < 0 ? 'out' : 'none'} className="shrink-0 font-medium" />
          </li>
        ))}
        {invoices > 0 && (
          <li className="flex items-start gap-3">
            <CreditCard size={24} weight="fill" aria-hidden className="shrink-0" />
            <span className="min-w-0 flex-1">
              Fatura aberta, a pagar
              {missing > 0 && (
                <span className="block text-p-warn">
                  Faltam <Money value={missing} /> na conta
                </span>
              )}
            </span>
            <Money value={invoices} className="shrink-0 font-medium" />
          </li>
        )}
        <li className="flex items-center gap-3 text-p-ink-2">
          <span className="min-w-0 flex-1">{invoices > 0 ? 'Ao todo, sem descontar a fatura' : 'Ao todo'}</span>
          <Money value={total} tone={total < 0 ? 'out' : 'none'} className="shrink-0 font-medium" />
        </li>
      </ul>
    </>
  )
}

interface SideProps {
  icon: typeof Bank
  label: string
  side: { total: number; places: MoneyPlace[] }
  className: string
}

function Side({ icon: Glyph, label, side, className }: SideProps) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="flex items-center gap-2 text-base text-p-ink-2">
        <Glyph size={20} weight="fill" aria-hidden className="shrink-0 text-p-ink" />
        {label}
      </p>
      <Money value={side.total} tone={side.total < 0 ? 'out' : 'none'} className="p-money-m mt-1 block" />
      {/* um lugar só: basta o nome; vários: cada um com o seu valor */}
      {side.places.map((p) => (
        <p key={p.id} className="mt-1 flex flex-wrap justify-between gap-x-2 text-sm text-p-ink-2">
          <span className="min-w-0 truncate">{p.label}</span>
          {side.places.length > 1 && <Money value={p.amount} tone={p.amount < 0 ? 'out' : 'none'} />}
        </p>
      ))}
    </div>
  )
}
