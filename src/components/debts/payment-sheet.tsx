'use client'

import { useState } from 'react'
import type { Debt } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { MoneyInput } from '@/components/ui/money-input'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { debtProgress } from '@/lib/domain/debts'
import { formatBRL, toCents } from '@/lib/domain/money'

interface Props {
  debt: Debt | null
  today: string
  onClose: () => void
  // aberta por cima do detalhe
  stacked?: boolean
}

export function PaymentSheet({ debt, today, onClose, stacked }: Props) {
  return (
    <Sheet open={!!debt} onClose={onClose} title={debt ? `Pagamento: ${debt.name}` : 'Pagamento'} stacked={stacked} stickyFooter>
      {debt && <PaymentForm debt={debt} today={today} onClose={onClose} />}
    </Sheet>
  )
}

function PaymentForm({ debt, today, onClose }: { debt: Debt; today: string; onClose: () => void }) {
  const { addDebtPayment } = useSnapshot()
  const { remaining, next } = debtProgress(debt, today)
  const [cents, setCents] = useState(next ? toCents(next) : 0)
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<{ amount?: string; date?: string }>({})

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const bad: typeof errors = {}
    if (cents <= 0) bad.amount = 'Informe o valor.'
    else if (cents > toCents(remaining)) bad.amount = `Faltam só ${formatBRL(remaining)}.`
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) bad.date = 'Informe a data.'
    else if (date > today) bad.date = 'A data ainda não chegou.'
    setErrors(bad)
    if (Object.keys(bad).length > 0) return
    const settles = cents === toCents(remaining)
    onClose()
    addDebtPayment(debt.id, { amount: cents / 100, date, note: note.trim() || null }).then(
      () => toast.success(settles ? 'Dívida quitada' : 'Pagamento registrado'),
      () => undefined,
    )
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field label="Valor" error={errors.amount} hint={`Faltam ${formatBRL(remaining)}`}>
        {(p) => <MoneyInput {...p} large autoFocus cents={cents} onChange={setCents} />}
      </Field>
      <Field label="Data" error={errors.date}>
        {(p) => <Input {...p} type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />}
      </Field>
      <Field label="Observação">
        {(p) => <Input {...p} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Opcional" autoComplete="off" />}
      </Field>
      <StickyActions>
        <Button type="submit" size="lg" block>
          Registrar pagamento
        </Button>
      </StickyActions>
    </form>
  )
}
