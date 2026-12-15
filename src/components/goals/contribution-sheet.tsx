'use client'

import { useState } from 'react'
import type { Goal } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/field'
import { MoneyInput } from '@/components/ui/money-input'
import { Segmented } from '@/components/ui/segmented'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { todayBR } from '@/lib/domain/dates'
import { formatBRL } from '@/lib/domain/money'

type Kind = 'guardar' | 'retirar'
const OPTIONS = [
  { value: 'guardar' as const, label: 'Guardar' },
  { value: 'retirar' as const, label: 'Retirar' },
]

interface Props {
  open: boolean
  goal: Goal | null
  onClose: () => void
  // stacked = aberta por cima do detalhe da meta
  stacked?: boolean
}

export function ContributionSheet({ open, goal, onClose, stacked }: Props) {
  return (
    <Sheet open={open && !!goal} onClose={onClose} title={goal ? goal.name : 'Guardar'} stacked={stacked} stickyFooter>
      {goal && <ContributionForm goal={goal} onClose={onClose} />}
    </Sheet>
  )
}

function ContributionForm({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const { addContribution, goalProgress } = useSnapshot()
  const saved = goalProgress(goal).saved
  const [kind, setKind] = useState<Kind>('guardar')
  const [cents, setCents] = useState(0)
  const [date, setDate] = useState(todayBR())
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<{ amount?: string; date?: string }>({})

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (cents <= 0) next.amount = 'Informe o valor.'
    else if (kind === 'retirar' && cents / 100 > saved + 0.001) {
      next.amount = saved > 0 ? `Você só tem ${formatBRL(saved)} guardado nesta meta.` : 'Não há nada guardado nesta meta para retirar.'
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) next.date = 'Informe a data.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    const label = kind === 'guardar' ? 'Guardado na meta' : 'Retirado da meta'
    onClose()
    addContribution(goal.id, { amount: kind === 'guardar' ? cents / 100 : -(cents / 100), date, note: note.trim() || null }).then(
      () => toast.success(label),
      () => undefined,
    )
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Segmented aria-label="Guardar ou retirar" options={OPTIONS} value={kind} onChange={(k) => { setKind(k); setErrors({}) }} />

      <Field label="Valor" error={errors.amount} hint={kind === 'retirar' ? `Guardado agora: ${formatBRL(saved)}` : undefined}>
        {(p) => <MoneyInput {...p} large autoFocus cents={cents} onChange={setCents} />}
      </Field>

      <Field label="Data" error={errors.date}>
        {(p) => <Input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
      </Field>

      <Field label="Observação">
        {(p) => <Textarea {...p} rows={2} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Opcional" />}
      </Field>

      <StickyActions>
        <Button type="submit" size="lg" block>
          {kind === 'guardar' ? 'Guardar na meta' : 'Retirar da meta'}
        </Button>
      </StickyActions>
    </form>
  )
}
