import { Bank, CreditCard, PiggyBank, Wallet } from '@phosphor-icons/react/dist/ssr'
import { Money } from '@/components/ui/money'
import type { MoneyPlace } from '@/lib/domain/wallets'

const ICON = { conta: Bank, guardado: PiggyBank, carteira: Wallet } as const

// Em que conta, caixinha ou carteira está o dinheiro de hoje, e a fatura que ainda vai sair dele.
export function MoneyPlaces({ places, invoices }: { places: MoneyPlace[]; invoices: number }) {
  return (
    <>
      <ul className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {places.map((p) => {
          const Glyph = ICON[p.kind]
          return (
            <li key={p.id} className="flex min-w-0 items-center gap-3">
              <Glyph size={24} weight="fill" aria-hidden className="shrink-0 text-p-ink" />
              <span className="min-w-0 flex-1 truncate text-base">{p.label}</span>
              <Money value={p.amount} tone={p.amount < 0 ? 'out' : 'none'} className="shrink-0 text-base font-medium" />
            </li>
          )
        })}
      </ul>
      {invoices > 0 && (
        <p className="mt-3 flex items-center gap-3 border-t border-p-line pt-3 text-base text-p-ink-2">
          <CreditCard size={24} weight="fill" aria-hidden className="shrink-0" />
          <span className="min-w-0 flex-1">Fatura aberta, a pagar</span>
          <Money value={invoices} className="shrink-0 font-medium" />
        </p>
      )}
    </>
  )
}
