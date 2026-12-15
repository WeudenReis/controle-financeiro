import { Bank, PiggyBank, Wallet } from '@phosphor-icons/react/dist/ssr'
import { Money } from '@/components/ui/money'
import { monthName } from '@/lib/client/format'
import type { MoneyPlace } from '@/lib/domain/wallets'

const ICON = { conta: Bank, guardado: PiggyBank, carteira: Wallet } as const

// Dentro do bloco da sobra: em que conta, caixinha ou carteira está o dinheiro hoje.
export function MoneyPlaces({ places, total, month }: { places: MoneyPlace[]; total: number; month: string }) {
  if (places.length === 0) return null
  return (
    <div className="mt-5 border-t border-p-line pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">Onde está o dinheiro hoje</h2>
        <Money value={total} tone={total < 0 ? 'out' : 'none'} className="text-base font-semibold" />
      </div>
      <ul className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {places.map((p) => {
          const Glyph = ICON[p.kind]
          return (
            <li key={p.id} className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-ctl bg-p-surface-2 text-p-ink">
                <Glyph size={18} aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate text-base">{p.label}</span>
              <Money value={p.amount} tone={p.amount < 0 ? 'out' : 'none'} className="shrink-0 text-base font-medium" />
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-sm text-p-ink-2">Conta também o que você já tinha antes de {monthName(month)}.</p>
    </div>
  )
}
