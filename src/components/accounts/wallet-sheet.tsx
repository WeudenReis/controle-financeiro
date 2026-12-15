'use client'

import { useMemo, useState } from 'react'
import { Plus, X } from '@phosphor-icons/react'
import type { Wallet } from '@/types/finance'
import { useRegister } from '@/components/layout/register-provider'
import { Button, IconButton } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Input, Select } from '@/components/ui/field'
import { MoneyInput } from '@/components/ui/money-input'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { cn } from '@/lib/utils'
import { shortDate } from '@/lib/client/format'
import { formatBRL, fromCents, toCents } from '@/lib/domain/money'
import { incomeTemplate, missingIncomeWeeks, planCheckin } from '@/lib/domain/wallets'

type Step = 'main' | 'correct' | 'rename'

// Folha de uma carteira. Ação principal: informar o que entrou em cada semana e quanto tem agora. O que
// entrou conta como ganho do mês; a diferença vira gasto.
// Só monta aberta, então o formulário nasce limpo.
export function WalletSheet({ wallet, onClose }: { wallet: Wallet; onClose: () => void }) {
  const { data, today, checkinWallet, updateWallet, deleteWallet } = useSnapshot()
  const register = useRegister()
  const [step, setStep] = useState<Step>('main')
  // carteira sem lançamento nenhum: o saldo informado ao criar já é o de agora
  const untouched = !(data?.transactions ?? []).some((t) => t.wallet_id === wallet.id)
  const [cents, setCents] = useState(untouched ? toCents(wallet.balance) : 0)
  const [touched, setTouched] = useState(untouched)
  const [received, setReceived] = useState<Record<string, number>>({})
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
  // mais usadas nesta carteira; antes de haver histórico, comida, combustível e mercado
  const usual = useMemo(() => {
    const n = new Map<string, number>()
    for (const t of data?.transactions ?? []) if (t.wallet_id === wallet.id && t.type === 'despesa') n.set(t.category, (n.get(t.category) ?? 0) + 1)
    return [...Array.from(n.entries()).sort((a, b) => b[1] - a[1]).map(([c]) => c), 'Alimentação', 'Transporte', 'Mercado', 'Lazer', 'Compras']
  }, [data, wallet.id])
  const chosen = category ?? lastCategory
  // gasto dividido: cada linha tira uma parte; o que sobrar fica na categoria principal
  const [split, setSplit] = useState<{ category: string; cents: number }[]>([])
  const splitIn = split.reduce((s, x) => s + x.cents, 0)
  const free = (keep?: string) => expenseCategories.filter((c) => c.name === keep || (c.name !== chosen && !split.some((x) => x.category === c.name)))

  const weeks = useMemo(() => missingIncomeWeeks(data?.transactions ?? [], wallet, today), [data, wallet, today])
  const template = useMemo(() => incomeTemplate(data?.transactions ?? [], wallet), [data, wallet])
  const entries = weeks.filter((w) => (received[w.start] ?? 0) > 0).map((w) => ({ amount: fromCents(received[w.start]), date: w.date }))
  const totalIn = entries.reduce((s, e) => s + toCents(e.amount), 0)
  // saldo de agora não informado: registra só as entradas
  const now = touched ? cents : toCents(wallet.balance) + totalIn
  const plan = planCheckin({ current: toCents(wallet.balance), received: totalIn, now, untouched })
  const changed = totalIn > 0 || plan.spent > 0 || plan.extra > 0
  const parts = [
    totalIn > 0 ? `Recebeu ${formatBRL(fromCents(totalIn))}` : '',
    plan.spent > 0 ? `${totalIn > 0 ? 'gastou' : 'Você gastou'} ${formatBRL(fromCents(plan.spent))}` : '',
  ].filter(Boolean)
  const monthDelta = totalIn + plan.extra - plan.spent
  const sentence = [
    parts.length > 0 ? `${parts.join(' e ')}${totalIn > 0 ? '' : ' desde a última vez'}.` : '',
    plan.extra > 0 ? `Tem ${formatBRL(fromCents(plan.extra))} a mais do que o esperado: entra como ganho.` : '',
    // por que o número do Início muda: a sobra do mês é o que entrou menos o que saiu
    totalIn > 0 && monthDelta !== 0 ? `A sobra do mês ${monthDelta > 0 ? 'sobe' : 'desce'} ${formatBRL(fromCents(Math.abs(monthDelta)))}, que é a diferença.` : '',
  ]
    .filter(Boolean)
    .join(' ')

  async function checkin() {
    setBusy(true)
    await checkinWallet(wallet.id, {
      balance: fromCents(now),
      category: plan.spent > 0 ? chosen : undefined,
      ...(plan.spent > 0 && splitIn > 0 ? { split: split.filter((x) => x.cents > 0).map((x) => ({ category: x.category, amount: fromCents(x.cents) })) } : {}),
      ...(entries.length > 0 ? { received: entries, income: { description: template.description, category: template.category } } : {}),
    }).then(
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

            {weeks.length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-base font-semibold">Quanto entrou em cada semana?</legend>
                {weeks.map((w, i) => (
                  <label key={w.start} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 text-base text-p-ink-2">
                      {shortDate(w.start)} a {shortDate(w.end)}
                    </span>
                    <MoneyInput
                      className="w-[140px] shrink-0"
                      autoFocus={i === 0}
                      aria-label={`Entrou de ${shortDate(w.start)} a ${shortDate(w.end)}`}
                      cents={received[w.start] ?? 0}
                      onChange={(c) => setReceived((r) => ({ ...r, [w.start]: c }))}
                    />
                  </label>
                ))}
                <p className="text-sm text-p-ink-2">{template.amount ? `Última entrada: ${formatBRL(template.amount)}. ` : ''}Deixe zerada a semana sem entrada.</p>
              </fieldset>
            )}

            <div className="flex flex-col gap-3">
              <Field label={`Quanto tem no ${wallet.name} agora?`}>
                {(p) => (
                  <MoneyInput
                    {...p}
                    large
                    autoFocus={weeks.length === 0}
                    cents={cents}
                    onChange={(c) => {
                      setCents(c)
                      setTouched(true)
                    }}
                  />
                )}
              </Field>
              {changed && (
                <p aria-live="polite" className="text-base font-medium">
                  {sentence}
                </p>
              )}
              {plan.spent > 0 && (
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-2 text-base font-semibold">Para onde foi?</legend>
                  <div className="flex items-center gap-2">
                    <Select aria-label="Categoria principal" value={chosen} onChange={(e) => setCategory(e.target.value)} className="min-w-0 flex-1">
                      {free(chosen).map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                    <span className={cn('w-[128px] shrink-0 pr-3 text-right text-base font-semibold tabular-nums', splitIn > plan.spent && 'text-p-out')}>{formatBRL(fromCents(plan.spent - splitIn))}</span>
                    {split.length > 0 && <span className="w-11 shrink-0" aria-hidden />}
                  </div>
                  {split.map((x, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Select
                        aria-label={`Categoria ${i + 2}`}
                        value={x.category}
                        onChange={(e) => setSplit((l) => l.map((y, k) => (k === i ? { ...y, category: e.target.value } : y)))}
                        className="min-w-0 flex-1"
                      >
                        {free(x.category).map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                      <MoneyInput
                        className="w-[128px] shrink-0"
                        aria-label={`Valor em ${x.category}`}
                        autoFocus
                        cents={x.cents}
                        onChange={(c) => setSplit((l) => l.map((y, k) => (k === i ? { ...y, cents: c } : y)))}
                      />
                      <IconButton aria-label={`Tirar ${x.category}`} onClick={() => setSplit((l) => l.filter((_, k) => k !== i))}>
                        <X size={18} aria-hidden />
                      </IconButton>
                    </div>
                  ))}
                  {splitIn > plan.spent && (
                    <p role="alert" className="text-sm text-p-out">
                      A divisão passa do que foi gasto.
                    </p>
                  )}
                  {free().length > 0 && split.length < 8 && (
                    <Button
                      variant="ghost"
                      className="self-start"
                      onClick={() => {
                        // sugere primeiro as categorias que ele já usou nesta carteira
                        const next = usual.find((n) => free().some((c) => c.name === n)) ?? free()[0].name
                        setSplit((l) => [...l, { category: next, cents: 0 }])
                      }}
                    >
                      <Plus size={18} aria-hidden />
                      Dividir com outra categoria
                    </Button>
                  )}
                </fieldset>
              )}
              <Button size="lg" block onClick={checkin} loading={busy} disabled={!changed || splitIn > plan.spent}>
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
