'use client'

import { useMemo, useState } from 'react'
import type { Wallet } from '@/types/finance'
import { useRegister } from '@/components/layout/register-provider'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Input, Select } from '@/components/ui/field'
import { MoneyInput } from '@/components/ui/money-input'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { formatBRL, fromCents, toCents } from '@/lib/domain/money'

type Step = 'main' | 'correct' | 'rename'

// Folha de uma carteira. Ação principal: informar quanto tem agora (o app registra a diferença como gasto).
// Só monta aberta, então o formulário nasce limpo.
export function WalletSheet({ wallet, onClose }: { wallet: Wallet; onClose: () => void }) {
  const { data, checkinWallet, updateWallet, deleteWallet } = useSnapshot()
  const register = useRegister()
  const [step, setStep] = useState<Step>('main')
  const [cents, setCents] = useState(0)
  const [touched, setTouched] = useState(false)
  const [name, setName] = useState(wallet.name)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)

  const expenseCategories = useMemo(() => (data?.categories ?? []).filter((c) => c.type === 'despesa'), [data])
  // categoria padrão do gasto: a última usada nesta carteira; senão Alimentação
  const lastCategory = useMemo(() => {
    const last = (data?.transactions ?? [])
      .filter((t) => t.wallet_id === wallet.id && t.description === `Gastos no ${wallet.name}`)
      .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))[0]
    return last?.category ?? (expenseCategories.some((c) => c.name === 'Alimentação') ? 'Alimentação' : 'Outros')
  }, [data, wallet.id, wallet.name, expenseCategories])
  const [category, setCategory] = useState<string | null>(null)
  const chosen = category ?? lastCategory

  const diff = cents - toCents(wallet.balance)
  const sentence =
    diff < 0
      ? `Você gastou ${formatBRL(fromCents(-diff))} desde a última vez.`
      : diff > 0
        ? `Entraram ${formatBRL(fromCents(diff))} que não estavam registrados.`
        : 'O saldo já bate, nada a registrar.'

  async function checkin() {
    setBusy(true)
    await checkinWallet(wallet.id, { balance: fromCents(cents), category: diff < 0 ? chosen : undefined }).then(
      () => {
        toast.success('Saldo atualizado')
        onClose()
      },
      () => undefined,
    )
    setBusy(false)
  }

  async function correct() {
    setBusy(true)
    await updateWallet(wallet.id, { balance: fromCents(cents) }).then(
      () => {
        toast.success('Saldo corrigido')
        onClose()
      },
      () => undefined,
    )
    setBusy(false)
  }

  async function rename(e: React.FormEvent) {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) {
      setNameError('Informe o nome da carteira.')
      return
    }
    setBusy(true)
    await updateWallet(wallet.id, { name: clean }).then(
      () => {
        toast.success('Carteira renomeada')
        onClose()
      },
      () => undefined,
    )
    setBusy(false)
  }

  async function remove() {
    await deleteWallet(wallet.id).then(
      () => {
        toast.success('Carteira apagada')
        setConfirming(false)
        onClose()
      },
      () => setConfirming(false),
    )
  }

  function startRegister(type: 'receita' | 'despesa') {
    const commission = (data?.categories ?? []).some((c) => c.type === 'receita' && c.name === 'Comissão')
    onClose()
    register.open(type, { walletId: wallet.id, category: type === 'receita' && commission ? 'Comissão' : undefined })
  }

  const title = step === 'correct' ? 'Corrigir saldo' : step === 'rename' ? 'Renomear carteira' : wallet.name

  return (
    <>
      <Sheet open onClose={onClose} title={title}>
        {step === 'main' && (
          <div className="flex flex-col gap-5">
            <p className="text-base text-p-ink-2">
              Saldo registrado <span className="font-semibold text-p-ink tabular-nums">{formatBRL(wallet.balance)}</span>
            </p>

            <div className="flex flex-col gap-3">
              <Field label={`Quanto tem no ${wallet.name} agora?`}>
                {(p) => (
                  <MoneyInput
                    {...p}
                    large
                    autoFocus
                    cents={cents}
                    onChange={(c) => {
                      setCents(c)
                      setTouched(true)
                    }}
                  />
                )}
              </Field>
              {touched && (
                <p aria-live="polite" className="text-base font-medium">
                  {sentence}
                </p>
              )}
              {touched && diff < 0 && (
                <Field label="Categoria do gasto">
                  {(p) => (
                    <Select {...p} value={chosen} onChange={(e) => setCategory(e.target.value)}>
                      {expenseCategories.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              )}
              <Button size="lg" block onClick={checkin} loading={busy} disabled={!touched || diff === 0}>
                Atualizar saldo
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-p-line pt-4">
              <Button variant="secondary" onClick={() => startRegister('receita')}>
                Registrar ganho
              </Button>
              <Button variant="secondary" onClick={() => startRegister('despesa')}>
                Registrar gasto
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setCents(toCents(wallet.balance))
                  setStep('correct')
                }}
              >
                Corrigir saldo
              </Button>
              <Button variant="secondary" onClick={() => setStep('rename')}>
                Renomear
              </Button>
              <Button variant="ghost" className="col-span-2 text-p-out" onClick={() => setConfirming(true)}>
                Apagar carteira
              </Button>
            </div>
          </div>
        )}

        {step === 'correct' && (
          <div className="flex flex-col gap-4">
            <Field label="Saldo certo" hint="Corrigir muda só o saldo. Nenhum gasto nem ganho é registrado.">
              {(p) => <MoneyInput {...p} large autoFocus cents={cents} onChange={setCents} />}
            </Field>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setStep('main')} disabled={busy}>
                Voltar
              </Button>
              <Button onClick={correct} loading={busy}>
                Corrigir saldo
              </Button>
            </div>
          </div>
        )}

        {step === 'rename' && (
          <form onSubmit={rename} className="flex flex-col gap-4" noValidate>
            <Field label="Nome" error={nameError}>
              {(p) => <Input {...p} data-autofocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="off" />}
            </Field>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setStep('main')} disabled={busy}>
                Voltar
              </Button>
              <Button type="submit" loading={busy}>
                Salvar nome
              </Button>
            </div>
          </form>
        )}
      </Sheet>

      <ConfirmDialog
        open={confirming}
        title={`Apagar ${wallet.name}?`}
        message="Os lançamentos continuam no histórico, só deixam de estar ligados a esta carteira."
        confirmLabel="Apagar carteira"
        onConfirm={remove}
        onClose={() => setConfirming(false)}
      />
    </>
  )
}

// Folha para criar uma carteira nova (nome e saldo de agora).
export function NewWalletSheet({ onClose }: { onClose: () => void }) {
  const { addWallet, data } = useSnapshot()
  const [name, setName] = useState('')
  const [cents, setCents] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) return setError('Informe o nome da carteira.')
    if ((data?.wallets ?? []).some((w) => w.name.toLowerCase() === clean.toLowerCase())) return setError('Já existe uma carteira com esse nome.')
    setBusy(true)
    await addWallet({ name: clean, balance: fromCents(cents) }).then(
      () => {
        toast.success('Carteira criada')
        onClose()
      },
      () => undefined,
    )
    setBusy(false)
  }

  return (
    <Sheet open onClose={onClose} title="Nova carteira">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Nome" error={error}>
          {(p) => <Input {...p} data-autofocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Caju" autoComplete="off" />}
        </Field>
        <Field label="Quanto tem agora?">{(p) => <MoneyInput {...p} cents={cents} onChange={setCents} />}</Field>
        <Button type="submit" size="lg" block loading={busy}>
          Criar carteira
        </Button>
      </form>
    </Sheet>
  )
}
