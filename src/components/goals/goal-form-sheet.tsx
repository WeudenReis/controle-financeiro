'use client'

import { useState } from 'react'
import type { Goal } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/field'
import { IconPicker } from '@/components/ui/icon-picker'
import { MoneyInput } from '@/components/ui/money-input'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { todayBR } from '@/lib/domain/dates'
import { toCents } from '@/lib/domain/money'
import { cn } from '@/lib/utils'
import { MONTH_NAMES, SUGGESTIONS, lastDayOf } from './goal-utils'

interface Props {
  open: boolean
  // sem meta = criar; com meta = editar
  goal?: Goal | null
  // sugestão escolhida no estado vazio (já traz nome e ícone)
  preset?: { name: string; icon: string } | null
  onClose: () => void
  // aberta por cima do detalhe da meta
  stacked?: boolean
}

export function GoalFormSheet({ open, goal, preset, onClose, stacked }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title={goal ? 'Editar meta' : 'Nova meta'} stacked={stacked} stickyFooter>
      <GoalForm goal={goal ?? null} preset={preset ?? null} onClose={onClose} />
    </Sheet>
  )
}

function GoalForm({ goal, preset, onClose }: { goal: Goal | null; preset: { name: string; icon: string } | null; onClose: () => void }) {
  const { addGoal, updateGoal } = useSnapshot()
  const thisYear = Number(todayBR().slice(0, 4))
  const [name, setName] = useState(goal?.name ?? preset?.name ?? '')
  const [icon, setIcon] = useState(goal?.icon ?? preset?.icon ?? 'Target')
  const [cents, setCents] = useState(goal ? toCents(goal.target) : 0)
  const [month, setMonth] = useState(goal?.deadline ? Number(goal.deadline.slice(5, 7)) : 0)
  const [year, setYear] = useState(goal?.deadline ? Number(goal.deadline.slice(0, 4)) : thisYear + 1)
  const [errors, setErrors] = useState<{ name?: string; amount?: string }>({})

  const firstYear = Math.min(thisYear, goal?.deadline ? Number(goal.deadline.slice(0, 4)) : thisYear)
  const years = Array.from({ length: thisYear + 30 - firstYear + 1 }, (_, i) => firstYear + i)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (!name.trim()) next.name = 'Dê um nome para a meta.'
    if (cents <= 0) next.amount = 'Informe o valor da meta.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    const deadline = month > 0 ? lastDayOf(year, month) : null
    onClose()
    if (goal) {
      updateGoal(goal.id, { name: name.trim(), target: cents / 100, deadline, icon }).then(
        () => toast.success('Meta salva'),
        () => undefined,
      )
    } else {
      addGoal({ name: name.trim(), target: cents / 100, deadline, icon }).then(
        () => toast.success('Meta criada'),
        () => undefined,
      )
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {!goal && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Sugestões</span>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => {
              const on = name === s.name
              return (
                <button
                  key={s.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setName(s.name)
                    setIcon(s.icon)
                    setErrors((x) => ({ ...x, name: undefined }))
                  }}
                  className={cn(
                    'inline-flex h-11 items-center rounded-pill border px-4 text-base font-medium transition-colors',
                    on ? 'border-transparent bg-p-brand text-p-brand-ink' : 'border-p-field bg-p-surface text-p-ink hover:bg-p-surface-2',
                  )}
                >
                  {s.name}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <Field label="Nome" error={errors.name}>
        {(p) => <Input {...p} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Carro novo" autoComplete="off" data-autofocus={goal ? undefined : true} />}
      </Field>

      <Field label="Valor da meta" error={errors.amount}>
        {(p) => <MoneyInput {...p} large cents={cents} onChange={setCents} />}
      </Field>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium" id="prazo-label">
          Prazo
        </span>
        <div className="grid grid-cols-2 gap-3" role="group" aria-labelledby="prazo-label">
          <Select aria-label="Mês do prazo" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            <option value={0}>Sem prazo</option>
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i + 1}>
                {m[0].toUpperCase() + m.slice(1)}
              </option>
            ))}
          </Select>
          <Select aria-label="Ano do prazo" value={year} disabled={month === 0} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </div>
        <p className="text-sm text-p-ink-2">Opcional. Vale o último dia do mês.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Ícone</span>
        <IconPicker value={icon} onChange={setIcon} />
      </div>

      <StickyActions>
        <Button type="submit" size="lg" block>
          {goal ? 'Salvar meta' : 'Criar meta'}
        </Button>
      </StickyActions>
    </form>
  )
}
