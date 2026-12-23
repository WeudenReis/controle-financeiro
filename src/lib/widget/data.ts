// O que o widget do iPhone mostra, tirado do mesmo snapshot e das mesmas contas das telas.
import type { PlanMoment, Snapshot } from '@/types/finance'
import { addMonths, monthKey } from '@/lib/domain/dates'
import { dailySpend } from '@/lib/domain/daily'
import { fromCents, toCents } from '@/lib/domain/money'
import { planBlocks, planMonth, type PlanBlock, type PlanInput } from '@/lib/domain/plan'
import { cardIds } from '@/lib/domain/summary'
import { moneyPlaces, moneySides } from '@/lib/domain/wallets'

export interface WidgetSide {
  moment: PlanMoment
  payday: string
  // o dinheiro deste recebimento já chegou
  received: boolean
  toPay: number
  blocks: PlanBlock[]
  limit: number | null
}

export interface WidgetBill {
  id: string
  name: string
  payday: string
  amount: number
}

export interface WidgetData {
  // o que ainda dá para gastar hoje; null sem recebimento no plano
  today: number | null
  account: number
  saved: number
  wallets: Array<{ label: string; amount: number }>
  // os dois próximos recebimentos com conta a pagar
  sides: WidgetSide[]
  // as contas em aberto desses recebimentos, na ordem em que vencem
  bills: WidgetBill[]
}

const SIDES = 2

export function widgetData(snap: Snapshot, today: string): WidgetData {
  const { saved, account, wallets } = moneySides(moneyPlaces(snap).places)
  const input: PlanInput = { plan: snap.plan, txs: snap.transactions, debts: snap.debts, cards: cardIds(snap.accounts), today, vault: snap.vault }
  const month = monthKey(today)
  // o que já foi pago sai da frente e dá lugar ao próximo recebimento
  const open = [month, addMonths(month, 1), addMonths(month, 2)]
    .map((m) => planMonth(input, m))
    .flatMap((view) => view.sides.map((side) => ({ side, view })))
    .filter((x) => x.side.toPay > 0)
    .slice(0, SIDES)
  return {
    today: dailySpend({ accounts: snap.accounts, banks: snap.banks, plan: input })?.left ?? null,
    account: account.total,
    saved: saved.total,
    wallets: wallets.map((w) => ({ label: w.label, amount: w.amount })),
    sides: open.map(({ side: s, view }) => ({ moment: s.moment, payday: s.payday, received: s.received, toPay: s.toPay, ...planBlocks(s, view) })),
    bills: open.flatMap(({ side: s }) =>
      s.bills
        .map((l) => ({ id: `${s.payday}-${l.item.id}`, name: l.item.name, payday: s.payday, amount: fromCents(toCents(l.value) - toCents(l.paid)) }))
        .filter((b) => b.amount > 0),
    ),
  }
}
