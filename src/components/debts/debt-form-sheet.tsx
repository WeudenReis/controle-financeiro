'use client'

import { useState } from 'react'
import type { Debt } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/field'
import { MoneyInput } from '@/components/ui/money-input'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { toCents } from '@/lib/domain/money'

interface Props {
  open: boolean
  // sem dívida = criar
  debt: Debt | null
  onClose: () => void
  stacked?: boolean
}

export function DebtFormSheet({ open, debt, onClose, stacked }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title={debt ? 'Editar dívida' : 'Nova dívida'} stacked={stacked} stickyFooter>
      <DebtForm debt={debt} onClose={onClose} />
    </Sheet>
  )
}

function DebtForm({ debt, onClose }: { debt: Debt | null; onClose: () => void }) {
  const { addDebt, updateDebt } = useSnapshot()
  const [name, setName] = useState(debt?.name ?? '')
  const [total, setTotal] = useState(debt ? toCents(debt.total) : 0)
  const [monthly, setMonthly] = useState(debt?.monthly ? toCents(debt.monthly) : 0)
  const [note, setNote] = useState(debt?.note ?? '')
  const [errors, setErrors] = useState<{ name?: string; total?: string }>({})

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const bad: typeof errors = {}
    if (!name.trim()) bad.name = 'Diga para quem é.'
    if (total <= 0) bad.total = 'Informe o valor total.'
    setErrors(bad)
    if (Object.keys(bad).length > 0) return
    const input = { name: name.trim(), total: total / 100, monthly: monthly > 0 ? monthly / 100 : null, note: note.trim() || null }
    onClose()
    ;(debt ? updateDebt(debt.id, input) : addDebt(input)).then(
      () => toast.success(debt ? 'Dívida salva' : 'Dívida criada'),
      () => undefined,
    )
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field label="Para quem" error={errors.name}>
        {(p) => <Input {...p} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" data-autofocus={debt ? undefined : true} />}
      </Field>
      <Field label="Valor total" error={errors.total} hint="O valor inteiro, sem descontar o que já pagou">
        {(p) => <MoneyInput {...p} large cents={total} onChange={setTotal} />}
      </Field>
      <Field label="Quanto pagar por mês" hint="Opcional">
        {(p) => <MoneyInput {...p} cents={monthly} onChange={setMonthly} />}
      </Field>
      <Field label="Observação">
        {(p) => <Textarea {...p} rows={3} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Do que é a dívida" />}
      </Field>
      <StickyActions>
        <Button type="submit" size="lg" block>
          {debt ? 'Salvar dívida' : 'Criar dívida'}
        </Button>
      </StickyActions>
    </form>
  )
}
