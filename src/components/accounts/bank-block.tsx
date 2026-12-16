'use client'

import { DotsThree } from '@phosphor-icons/react'
import type { Account, BankItem } from '@/types/finance'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { Button, IconButton } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Money } from '@/components/ui/money'
import { bankBrand } from '@/lib/bank-brands'
import { fullDateTime, timeAgo } from '@/lib/client/relative-time'
import { whenLabel } from '@/lib/domain/bank-reads'
import { formatBRL } from '@/lib/domain/money'
import { cn } from '@/lib/utils'

const STATUS: Record<BankItem['status'], { label: string; tone: BadgeTone }> = {
  ok: { label: 'Em dia', tone: 'in' },
  reconnect: { label: 'Reconectar', tone: 'warn' },
  error: { label: 'Com erro', tone: 'out' },
}

// Monograma do banco: cor sólida da marca, sem logotipo inventado.
function BankMark({ name }: { name: string }) {
  const brand = bankBrand(name)
  return (
    <span
      aria-hidden
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-ctl text-base font-bold"
      style={{ backgroundColor: brand.badgeBg, color: brand.badgeFg }}
    >
      {brand.initials}
    </span>
  )
}

function AccountRow({ account }: { account: Account }) {
  const credit = account.type === 'CREDIT'
  const limit = credit ? account.credit_limit : null
  const used = limit && limit > 0 ? Math.min(1, Math.max(0, account.balance / limit)) : 0
  const pct = Math.round(used * 100)
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center text-p-ink">
          <Icon name={credit ? 'CreditCard' : 'Bank'} size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-medium">{account.name}</p>
          {credit && <p className="text-sm text-p-ink-2">Fatura aberta</p>}
        </div>
        <Money value={account.balance} className="text-lg font-semibold" />
      </div>
      {limit !== null && limit > 0 && (
        <div className="mt-2.5 pl-9">
          <div
            role="progressbar"
            aria-label={`Limite usado em ${account.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-2 overflow-hidden rounded-pill bg-p-surface-2"
          >
            <div className={cn('h-full rounded-pill', used >= 0.9 ? 'bg-p-out' : 'bg-p-brand')} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-sm text-p-ink-2">de {formatBRL(limit)} de limite</p>
        </div>
      )}
    </li>
  )
}

interface BankBlockProps {
  bank: BankItem
  accounts: Account[]
  now: number
  busy: boolean
  onReconnect: () => void
  onOptions: () => void
}

// Um bloco por banco: nome, estado, quando atualizou e as contas dentro.
export function BankBlock({ bank, accounts, now, busy, onReconnect, onOptions }: BankBlockProps) {
  const st = STATUS[bank.status]
  const needsAction = bank.status === 'reconnect'
  // em dia: só quando atualiza de novo. Passou de um dia sem dado novo: há quanto tempo está parado.
  const seen = bank.read_at ?? bank.last_sync_at
  const stale = !seen || now - Date.parse(seen) > 26 * 3600_000
  const next = !stale && bank.status === 'ok' && bank.next_read_at && Date.parse(bank.next_read_at) > now ? bank.next_read_at : null
  return (
    <section aria-label={bank.name} className="p-card p-4 lg:p-5">
      <div className="flex items-center gap-3">
        <BankMark name={bank.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="truncate text-xl font-semibold">{bank.name}</h2>
            {bank.status !== 'ok' && <Badge tone={st.tone}>{st.label}</Badge>}
          </div>
          {stale && (
            <p className="mt-0.5 text-sm text-p-ink-2" title={seen ? fullDateTime(seen) : undefined}>
              {seen ? `Atualizado ${timeAgo(seen, now)}` : 'Ainda não atualizado'}
            </p>
          )}
          {next && <p className="mt-0.5 text-sm text-p-ink-2">Atualiza {whenLabel(next, now)}</p>}
          {bank.status === 'error' && bank.last_error && (
            <p className="mt-1 truncate text-sm text-p-out" title={bank.last_error}>
              {bank.last_error}
            </p>
          )}
        </div>
        <IconButton variant="ghost" aria-label={`Opções de ${bank.name}`} onClick={onOptions} className="-mr-2 -mt-1">
          <DotsThree size={24} weight="bold" aria-hidden />
        </IconButton>
      </div>

      {needsAction && (
        <Button variant="primary" block className="mt-3" onClick={onReconnect} loading={busy}>
          Reconectar {bank.name}
        </Button>
      )}

      {bank.invested !== null && (
        <div className="mt-4 flex items-center gap-3 rounded-ctl bg-p-surface-2 px-3 py-2.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center text-p-ink">
            <Icon name="PiggyBank" size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-medium">Caixinhas</p>
          </div>
          <Money value={bank.invested} className="text-lg font-semibold" />
        </div>
      )}

      <div className="mt-4 border-t border-p-line pt-4">
        {accounts.length === 0 ? (
          <p className="text-base text-p-ink-2">Nenhuma conta importada ainda. Use Atualizar agora.</p>
        ) : (
          <ul className="p-divide">
            {accounts.map((a) => (
              <AccountRow key={a.id} account={a} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
