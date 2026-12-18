'use client'

import Link from 'next/link'
import { ArrowUDownLeft, ArrowsLeftRight, CalendarBlank, Car, CheckCircle, Coins, CreditCard, EyeSlash, Hamburger, Info, Percent, PiggyBank, Repeat, Warning } from '@phosphor-icons/react'
import type { Category, Transaction } from '@/types/finance'
import { CategoryTile } from '@/components/transactions/tx-parts'
import { Money } from '@/components/ui/money'
import { monthName, shortDate } from '@/lib/client/format'
import { formatBRL } from '@/lib/domain/money'
import type { PersonFlow, SavingTip, TipKind } from '@/lib/domain/spending'
import type { Insight, MonthSummary } from '@/lib/domain/types'
import { cn } from '@/lib/utils'

// ───────────── Recebido ─────────────

export function IncomeBlock({ month, sum, categories }: { month: string; sum: MonthSummary; categories: Category[] }) {
  if (sum.income <= 0) return <p className="py-3 text-base text-p-ink-2">Nenhuma entrada em {monthName(month)} ainda.</p>
  const fixedFrac = sum.income > 0 ? (sum.incomeRecurring / sum.income) * 100 : 0
  return (
    <div>
      <Money value={sum.income} className="p-money-s block" />
      <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-pill" role="img" aria-label={`Do total recebido, ${Math.round(fixedFrac)}% é salário e fixos e ${Math.round(100 - fixedFrac)}% é ganho extra`}>
        {sum.incomeRecurring > 0 && <span className="h-full bg-p-brand" style={{ width: `${fixedFrac}%` }} />}
        {sum.incomeExtra > 0 && <span className="h-full bg-p-info" style={{ width: `${100 - fixedFrac}%` }} />}
      </div>
      <dl className="mt-3 flex flex-col gap-2 text-base">
        <div className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-sm bg-p-brand" aria-hidden />
            Salário e fixos
          </dt>
          <dd><Money value={sum.incomeRecurring} className="font-medium" /></dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-sm bg-p-info" aria-hidden />
            Ganho extra
          </dt>
          <dd><Money value={sum.incomeExtra} className="font-medium" /></dd>
        </div>
      </dl>
      <ul className="p-divide mt-4 border-t border-p-line">
        {sum.incomeByCategory.map((c) => (
          <li key={c.name} className="flex items-center gap-3 py-2.5">
            <CategoryTile icon={categories.find((k) => k.name === c.name && k.type === 'receita')?.icon} size={32} />
            <span className="min-w-0 flex-1 truncate text-base">{c.name}</span>
            <span className="shrink-0 text-base tabular-nums">
              <Money value={c.amount} className="font-medium" />
              <span className="ml-2 inline-block w-9 text-right text-sm normal-nums text-p-ink-2">{Math.round(c.pct)}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ───────────── Fixos, parcelas e variáveis ─────────────

export function Composition({ sum }: { sum: MonthSummary }) {
  const parts = [
    { key: 'fixos', label: 'Fixos', value: sum.expensesFixed, swatch: 'bg-p-brand' },
    { key: 'parcelas', label: 'Parcelas', value: sum.expensesInstallments, swatch: 'bg-p-info' },
    { key: 'variaveis', label: 'Variáveis', value: sum.expensesVariable, swatch: 'bg-p-field' },
  ]
  const total = parts.reduce((s, p) => s + p.value, 0)
  const committed = sum.expensesFixed + sum.expensesInstallments
  const pctOfIncome = sum.income > 0 ? Math.round((committed / sum.income) * 100) : null
  return (
    <div>
      <div
        className="flex h-4 gap-0.5 overflow-hidden rounded-pill"
        role="img"
        aria-label={parts.map((p) => `${p.label} ${formatBRL(p.value)}`).join(', ')}
      >
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span key={p.key} className={cn('h-full', p.swatch)} style={{ width: `${(p.value / total) * 100}%`, minWidth: 6 }} />
          ))}
      </div>
      <dl className="mt-4 flex flex-col gap-2.5 text-base">
        {parts.map((p) => (
          <div key={p.key} className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2">
              <span className={cn('h-3 w-3 shrink-0 rounded-sm', p.swatch)} aria-hidden />
              {p.label}
            </dt>
            <dd className="tabular-nums">
              <Money value={p.value} className="font-medium" />
              <span className="ml-2 inline-block w-9 text-right text-sm normal-nums text-p-ink-2">{total > 0 ? Math.round((p.value / total) * 100) : 0}%</span>
            </dd>
          </div>
        ))}
      </dl>
      {pctOfIncome !== null && committed > 0 && (
        <p className="mt-4 border-t border-p-line pt-3 text-base text-p-ink-2">
          <strong className="font-semibold text-p-ink">{pctOfIncome}%</strong> do recebido vai para fixos e parcelas
        </p>
      )}
    </div>
  )
}

// ───────────── Fora dos gastos ─────────────

const NATURE_TEXT: Record<string, { icon: typeof ArrowsLeftRight; text: string }> = {
  transferencia: { icon: ArrowsLeftRight, text: 'entre suas contas' },
  fatura: { icon: CreditCard, text: 'de fatura: as compras já contaram' },
  investimento: { icon: PiggyBank, text: 'guardados ou resgatados' },
  ignorada: { icon: EyeSlash, text: 'que você mandou ignorar' },
}

export function ExcludedBlock({ month, sum, isCurrent }: { month: string; sum: MonthSummary; isCurrent: boolean }) {
  const rows: Array<{ key: string; icon: typeof ArrowsLeftRight; amount: number; text: string }> = []
  for (const b of sum.excluded) {
    const t = NATURE_TEXT[b.nature]
    // a fatura aparece na conta e no cartão: vale só o que foi pago
    if (b.nature === 'fatura') {
      if (sum.invoicePaid > 0) rows.push({ key: b.nature, icon: t.icon, amount: sum.invoicePaid, text: t.text })
      continue
    }
    if (t && b.total > 0) rows.push({ key: b.nature, icon: t.icon, amount: b.total, text: t.text })
  }
  if (sum.refunds > 0) rows.push({ key: 'estorno', icon: ArrowUDownLeft, amount: sum.refunds, text: 'em estornos, já abatidos' })
  if (sum.scheduled.amount > 0)
    rows.push({
      key: 'agendado',
      icon: CalendarBlank,
      amount: sum.scheduled.amount,
      text: `agendados`,
    })
  if (rows.length === 0) return null
  return (
    <ul className="flex flex-col gap-3 pt-1">
      {rows.map((r) => (
        <li key={r.key} className="flex items-start gap-3">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center text-p-ink">
            <r.icon size={24} weight="fill" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 pt-1 text-base text-p-ink-2">
            <Money value={r.amount} className="font-semibold text-p-ink" /> {r.text}
          </p>
        </li>
      ))}
    </ul>
  )
}

export function hasExcluded(sum: MonthSummary): boolean {
  return sum.refunds > 0 || sum.scheduled.amount > 0 || sum.excluded.some((b) => (b.nature === 'fatura' ? sum.invoicePaid : b.total) > 0 && NATURE_TEXT[b.nature])
}

// ───────────── Onde dá para economizar ─────────────

const TIP_ICON: Record<TipKind, typeof Coins> = {
  juros: Percent,
  parcelamento: CreditCard,
  delivery: Hamburger,
  corridas: Car,
  pequenos: Coins,
  assinaturas: Repeat,
}

export function SavingTips({ items }: { items: SavingTip[] }) {
  return (
    <ul className="p-divide">
      {items.map((t) => {
        const Icon = TIP_ICON[t.kind]
        return (
          <li key={`${t.kind}-${t.title}-${t.amount}`} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center text-p-ink">
              <Icon size={22} weight="fill" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold">{t.title}</p>
              <p className="text-sm text-p-ink-2">{t.note}</p>
            </div>
            <Money value={t.amount} className="shrink-0 text-base font-semibold" />
          </li>
        )
      })}
    </ul>
  )
}

// ───────────── Pix para pessoas ─────────────

export function PeopleList({ items, max = 6 }: { items: PersonFlow[]; max?: number }) {
  const shown = items.slice(0, max)
  const rest = items.slice(max)
  const restTotal = rest.reduce((s, p) => s + p.sent, 0)
  return (
    <div>
      <ul className="p-divide">
        {shown.map((p) => (
          <li key={p.key} className="flex items-center gap-3 py-2.5 first:pt-0">
            <div className="min-w-0 flex-1">
              <p className="truncate text-base">{p.name}</p>
              {(p.count > 1 || p.back > 0) && (
                <p className="text-sm text-p-ink-2">
                  {p.count > 1 && `${p.count} vezes`}
                  {p.count > 1 && p.back > 0 && ', '}
                  {p.back > 0 && `devolveu ${formatBRL(p.back)}`}
                </p>
              )}
            </div>
            <Money value={p.sent} className="shrink-0 text-base font-medium" />
          </li>
        ))}
        {rest.length > 0 && (
          <li className="flex items-center gap-3 py-2.5 text-p-ink-2">
            <p className="min-w-0 flex-1 text-base">Outras {rest.length} pessoas</p>
            <Money value={restTotal} className="shrink-0 text-base" />
          </li>
        )}
      </ul>
      <Link href="/organize" className="mt-3 inline-flex min-h-[44px] items-center text-base font-semibold text-p-ink underline underline-offset-4">
        Dizer o que é cada um
      </Link>
    </div>
  )
}

// ───────────── Vale olhar ─────────────

export function InsightList({ items }: { items: Insight[] }) {
  return (
    <ul className="flex flex-col gap-4 pt-1">
      {items.map((a) => (
        <li key={a.id} className="flex gap-3">
          <span className={a.tone === 'atencao' ? 'text-p-warn' : a.tone === 'bom' ? 'text-p-in' : 'text-p-info'}>
            {a.tone === 'atencao' ? <Warning size={22} weight="fill" aria-hidden /> : a.tone === 'bom' ? <CheckCircle size={22} weight="fill" aria-hidden /> : <Info size={22} weight="fill" aria-hidden />}
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold">{a.title}</p>
            <p className="text-base text-p-ink-2">{a.text}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

// ───────────── Maiores gastos ─────────────

export function TopExpenses({ items, onOpen }: { items: Transaction[]; onOpen: (id: string) => void }) {
  return (
    <ul className="p-divide -mx-2">
      {items.map((t) => (
        <li key={t.id}>
          <button type="button" onClick={() => onOpen(t.id)} className="flex min-h-[56px] w-full items-center gap-3 rounded-ctl px-2 py-2 text-left transition-colors hover:bg-p-surface-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-medium">{t.description}</span>
              <span className="flex gap-3 text-sm text-p-ink-2">
                <span>{shortDate(t.date)}</span>
                <span className="truncate">{t.category}</span>
              </span>
            </span>
            <Money value={t.amount} className="shrink-0 text-base font-medium" />
          </button>
        </li>
      ))}
    </ul>
  )
}
