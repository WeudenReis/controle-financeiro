'use client'

import { useState } from 'react'
import { Plus } from '@phosphor-icons/react'
import type { Wallet } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Money } from '@/components/ui/money'
import { NewWalletSheet, WalletSheet } from './wallet-sheet'

// Carteiras: o que nenhum banco conecta (cartão Caju, dinheiro em mão). Saldo separado do saldo dos bancos.
export function WalletsBlock({ wallets }: { wallets: Wallet[] }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const open = wallets.find((w) => w.id === openId) ?? null

  return (
    <section aria-label="Carteiras" className="p-card">
      <div className="flex flex-col gap-3 px-4 pb-3 pt-4 sm:flex-row sm:items-start sm:justify-between lg:px-5 lg:pt-5">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold">Carteiras</h2>
          <p className="mt-0.5 text-base text-p-ink-2">Caju e dinheiro em mão, que nenhum banco conecta. O saldo não entra no dos bancos.</p>
        </div>
        <Button variant="secondary" onClick={() => setCreating(true)} className="self-start sm:shrink-0">
          <Plus size={18} aria-hidden />
          Nova carteira
        </Button>
      </div>
      {wallets.length > 0 && (
        <ul className="p-divide mt-1 border-t border-p-line">
          {wallets.map((w) => (
            <li key={w.id}>
              <button type="button" onClick={() => setOpenId(w.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-p-surface-2 lg:px-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ctl bg-p-surface-2 text-p-ink">
                  <Icon name="Wallet" size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-medium">{w.name}</span>
                  <span className="block text-sm text-p-ink-2">Saldo</span>
                </span>
                <Money value={w.balance} className="text-lg font-semibold" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <WalletSheet key={open.id} wallet={open} onClose={() => setOpenId(null)} />}
      {creating && <NewWalletSheet onClose={() => setCreating(false)} />}
    </section>
  )
}
