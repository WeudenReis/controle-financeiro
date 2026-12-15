'use client'

import { useMemo, useState } from 'react'
import type { Snapshot } from '@/types/finance'
import { useRegister } from '@/components/layout/register-provider'
import { Button } from '@/components/ui/button'
import { monthName } from '@/lib/client/format'
import { monthKey } from '@/lib/domain/dates'
import { formatBRL } from '@/lib/domain/money'
import { walletReminders } from '@/lib/domain/wallets'
import { WalletSheet } from './wallet-sheet'

// Início: lembra da comissão da semana e do saldo parado da carteira (regra em lib/domain/wallets.ts).
export function WalletReminders({ data, today }: { data: Snapshot; today: string }) {
  const register = useRegister()
  const [openId, setOpenId] = useState<string | null>(null)
  const reminders = useMemo(() => walletReminders(data.transactions, data.wallets, today), [data.transactions, data.wallets, today])
  const open = data.wallets.find((w) => w.id === openId) ?? null

  if (reminders.length === 0) return null
  return (
    <>
      {reminders.map((r) => (
        <section key={r.wallet.id} aria-label={r.commissionDue ? 'Comissão da semana' : `Saldo de ${r.wallet.name}`} className="p-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between lg:p-5">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">{!r.last ? `Quanto entrou no ${r.wallet.name}?` : r.commissionDue ? 'Comissão da semana' : `Saldo de ${r.wallet.name}`}</h2>
            <p className="mt-0.5 text-base text-p-ink-2">
              {!r.last
                ? `Você informou só a sobra. Diga o que entrou em ${monthName(monthKey(today))} para o ganho do mês ficar certo.`
                : r.commissionDue ? `A comissão do ${r.wallet.name} desta semana ainda não foi registrada.` : `O saldo de ${r.wallet.name} não é atualizado há mais de 7 dias.`}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row">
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
