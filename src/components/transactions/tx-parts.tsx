'use client'

import type { Account, Category, Transaction, TransactionNature, Wallet } from '@/types/finance'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import { Money } from '@/components/ui/money'
import { cn } from '@/lib/utils'

export const NATURE_BADGE: Record<Exclude<TransactionNature, 'comum'>, string> = {
  transferencia: 'Transferência própria',
  fatura: 'Fatura',
  investimento: 'Investimento',
  estorno: 'Estorno',
  ignorada: 'Ignorado',
}

export interface TxBadge {
  label: string
  tone: BadgeTone
}

// Selos da linha: recorrente, parcela, agendado, pendente e, se não conta, por quê.
export function txBadges(tx: Transaction, recurringIds: Set<string>): TxBadge[] {
  const out: TxBadge[] = []
  if (tx.installment_total && tx.installment_total > 1 && tx.installment_number) {
    out.push({ label: `Parcela ${tx.installment_number} de ${tx.installment_total}`, tone: 'neutral' })
  } else if (recurringIds.has(tx.id) || tx.is_recurring) {
    out.push({ label: 'Recorrente', tone: 'info' })
  }
  if (tx.status === 'agendado') out.push({ label: 'Agendado', tone: 'warn' })
  if (tx.status === 'pendente') out.push({ label: 'Pendente', tone: 'warn' })
  if (tx.nature !== 'comum') out.push({ label: NATURE_BADGE[tx.nature], tone: 'neutral' })
  return out
}

// Estorno de despesa e crédito de receita entram como dinheiro que voltou; o resto segue o tipo.
export function txTone(tx: Transaction): 'in' | 'out' {
  if (tx.nature === 'estorno') return 'in'
  return tx.type === 'receita' ? 'in' : 'out'
}

export function categoryIcon(categories: Category[], tx: Pick<Transaction, 'category' | 'type'>): string | undefined {
  return categories.find((c) => c.name === tx.category && c.type === tx.type)?.icon
}

export function accountLabel(accounts: Account[], tx: Transaction, wallets: Wallet[] = []): string {
  if (tx.wallet_id) return wallets.find((w) => w.id === tx.wallet_id)?.name ?? 'Manual'
  if (!tx.account_id) return 'Manual'
  const a = accounts.find((x) => x.id === tx.account_id)
  return a ? a.bank_name : 'Banco'
}

export function CategoryTile({ icon, size = 40, className }: { icon?: string; size?: number; className?: string }) {
  // só o ícone, preenchido, sem caixa (pedido do dono em 15/12)
  const px = Math.round(size * 0.62)
  return (
    <span className={cn('flex shrink-0 items-center justify-center text-p-ink', className)} style={{ width: px, height: px }}>
      <Icon name={icon} size={px} />
    </span>
  )
}

export function BadgeList({ badges, className }: { badges: TxBadge[]; className?: string }) {
  if (badges.length === 0) return null
  return (
    <span className={cn('flex flex-wrap items-center gap-1', className)}>
      {badges.map((b) => (
        <Badge key={b.label} tone={b.tone}>
          {b.label}
        </Badge>
      ))}
    </span>
  )
}

interface RowProps {
  tx: Transaction
  categories: Category[]
  recurringIds: Set<string>
  onOpen: (id: string) => void
  // linha que acabou de chegar de outro aparelho (realce de 1,5 s)
  flash?: boolean
}

// Linha de lista (celular e Início): ícone, descrição, categoria e selos; valor à direita.
export function TransactionRow({ tx, categories, recurringIds, onOpen, flash }: RowProps) {
  const badges = txBadges(tx, recurringIds)
  const counts = tx.nature === 'comum' || tx.nature === 'estorno'
  return (
    <button
      type="button"
      onClick={() => onOpen(tx.id)}
      className={cn('flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 lg:px-6 text-left transition-colors hover:bg-p-surface-2', flash && 'p-anim-flash')}
    >
      <CategoryTile icon={categoryIcon(categories, tx)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-medium">{tx.description}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm text-p-ink-2">{tx.category}</span>
          <BadgeList badges={badges} />
        </span>
      </span>
      <Money value={tx.amount} tone={txTone(tx)} signed className={cn('shrink-0 text-base font-medium', !counts && 'text-p-ink-2')} />
    </button>
  )
}
