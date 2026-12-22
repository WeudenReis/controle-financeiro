'use client'

import { useMemo, useState } from 'react'
import type { Snapshot } from '@/types/finance'
import { useRegister } from '@/components/layout/register-provider'
import { Button } from '@/components/ui/button'
import { formatBRL } from '@/lib/domain/money'
import { walletReminders } from '@/lib/domain/wallets'
import { cn } from '@/lib/utils'
import { WalletSheet } from './wallet-sheet'

// Início: lembra da comissão da semana e do saldo parado da carteira (regra em lib/domain/wallets.ts).
export function WalletReminders({ data, today, className }: { data: Snapshot; today: string; className?: string }) {
  const register = useRegister()
  const [openId, setOpenId] = useState<string | null>(null)
  const reminders = useMemo(() => walletReminders(data.transactions, data.wallets, today), [data.transactions, data.wallets, today])
  const open = data.wallets.find((w) => w.id === openId) ?? null

  if (reminders.length === 0) return null
  return (
    <>
      {reminders.map((r) => (
        <section key={r.wallet.id} aria-label={r.commissionDue ? 'Comissão da semana' : `Saldo de ${r.wallet.name}`} className={cn('p-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between lg:p-6', className)}>
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">{!r.last ? `Quanto entrou no ${r.wallet.name}?` : r.commissionDue ? `Comissão do ${r.wallet.name}` : `Saldo do ${r.wallet.name}`}</h2>
            {r.last && <p className="mt-0.5 text-base text-p-ink-2">{r.commissionDue ? 'Falta a desta semana' : 'Parado há mais de 7 dias'}</p>}
          </div>
          <div className="flex gap-2 max-sm:[&>button]:flex-1 max-sm:[&>button]:px-3 sm:shrink-0">
            {r.commissionDue && r.last && (
              <Button
                onClick={() => register.open('receita', { walletId: r.wallet.id, amount: r.last?.amount, category: r.last?.category, description: r.last?.description })}
              >
                Registrar {formatBRL(r.last.amount)}
              </Button>
            )}
            <Button variant={r.last ? 'secondary' : 'primary'} onClick={() => setOpenId(r.wallet.id)}>
              {r.last ? 'Atualizar saldo' : 'Informar o que entrou'}
            </Button>
          </div>
        </section>
      ))}
      {open && <WalletSheet key={open.id} wallet={open} onClose={() => setOpenId(null)} />}
    </>
  )
}
