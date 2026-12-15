'use client'

import { useState } from 'react'
import { ArrowsClockwise, LinkBreak } from '@phosphor-icons/react'
import type { BankItem } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

interface BankOptionsSheetProps {
  bank: BankItem | null
  onClose: () => void
  onReconnect: (bank: BankItem) => void
  // devolve false quando falhou (o aviso de erro já foi mostrado e a folha fica aberta)
  onDisconnect: (bank: BankItem, purge: boolean) => Promise<boolean>
}

const CHOICES = [
  { purge: false, title: 'Manter os lançamentos já importados', text: 'Só as contas e o saldo saem da tela.' },
  { purge: true, title: 'Apagar também os lançamentos deste banco', text: 'Tudo o que veio dele some do histórico.' },
]

// Opções de um banco: reconectar ou desconectar (com a escolha do que fazer com os lançamentos).
export function BankOptionsSheet({ bank, onClose, onReconnect, onDisconnect }: BankOptionsSheetProps) {
  const [step, setStep] = useState<'menu' | 'disconnect'>('menu')
  const [purge, setPurge] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!bank) return null

  function close() {
    if (busy) return
    setStep('menu')
    setPurge(false)
    onClose()
  }

  async function confirm() {
    if (!bank) return
    setBusy(true)
    const done = await onDisconnect(bank, purge)
    setBusy(false)
    if (done) {
      setStep('menu')
      setPurge(false)
    }
  }

  if (step === 'menu') {
    return (
      <Sheet open onClose={close} title={bank.name} size="sm">
        <div className="flex flex-col gap-2">
          <Button
            variant="secondary"
            size="lg"
            className="justify-start"
            onClick={() => {
              onReconnect(bank)
              close()
            }}
          >
            <ArrowsClockwise size={20} weight="fill" aria-hidden />
            Reconectar
          </Button>
          <Button variant="secondary" size="lg" className="justify-start text-p-out" onClick={() => setStep('disconnect')}>
            <LinkBreak size={20} weight="fill" aria-hidden />
            Desconectar
          </Button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet
      open
      onClose={close}
      title={`Desconectar ${bank.name}`}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={confirm} loading={busy}>
            Desconectar
          </Button>
        </div>
      }
    >
      <div role="radiogroup" aria-label="O que fazer com os lançamentos" className="flex flex-col gap-2">
        {CHOICES.map((c) => {
          const on = purge === c.purge
          return (
            <button
              key={String(c.purge)}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPurge(c.purge)}
              className={cn(
                'rounded-ctl border px-4 py-3 text-left transition-colors',
                on ? 'border-p-brand bg-p-brand text-p-brand-ink' : 'border-p-field bg-p-surface text-p-ink hover:bg-p-surface-2',
              )}
            >
              <span className="block text-base font-semibold">{c.title}</span>
              <span className={cn('mt-0.5 block text-sm', on ? 'text-p-brand-ink' : 'text-p-ink-2')}>{c.text}</span>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}
