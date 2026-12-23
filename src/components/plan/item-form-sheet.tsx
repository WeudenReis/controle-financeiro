'use client'

import { useMemo, useState } from 'react'
import { X } from '@phosphor-icons/react'
import type { PlanItem, PlanKind, PlanMoment } from '@/types/finance'
import { Button, IconButton } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input, Select } from '@/components/ui/field'
import { MoneyInput } from '@/components/ui/money-input'
import { Segmented } from '@/components/ui/segmented'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { monthTitle } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { prettyBankText } from '@/lib/domain/bank-description'
import { addDays, addMonths } from '@/lib/domain/dates'
import { toCents } from '@/lib/domain/money'
import { planKeys } from '@/lib/domain/plan'
import { MOMENT_LABEL } from './plan-utils'

export interface ItemDraft {
  // null = criar
  item: PlanItem | null
  kind: PlanKind
  moment: PlanMoment
}

const NOUN: Record<PlanKind, string> = { entrada: 'entrada', conta: 'conta', reserva: 'gasto do dia a dia' }
const MAX_KEYS = 12
const MONTHS_AHEAD = 24
const LOOK_BACK = 120

export function ItemFormSheet({ draft, month, stacked, onClose }: { draft: ItemDraft | null; month: string; stacked?: boolean; onClose: () => void }) {
  return (
    <Sheet open={!!draft} onClose={onClose} title={draft ? `${draft.item ? 'Editar' : 'Nova'} ${NOUN[draft.kind]}` : ''} stacked={stacked} stickyFooter>
      {draft && <Form draft={draft} month={month} onClose={onClose} />}
    </Sheet>
  )
}

function Form({ draft, month, onClose }: { draft: ItemDraft; month: string; onClose: () => void }) {
  const { data, today, addPlanItem, updatePlanItem } = useSnapshot()
  const { item, kind } = draft
  const bill = kind === 'conta'
  const [name, setName] = useState(item?.name ?? (kind === 'entrada' ? (draft.moment === 'salario' ? 'Salário' : 'Comissão') : ''))
  const [amount, setAmount] = useState(item ? toCents(item.amount) : 0)
  const [moment, setMoment] = useState<PlanMoment>(draft.moment)
  const [match, setMatch] = useState<string[]>(item?.match ?? [])
  const [varies, setVaries] = useState(item?.varies ?? false)
  const [until, setUntil] = useState(item?.until_month ?? '')
  const [debtId, setDebtId] = useState(item?.debt_id ?? '')
  const [full, setFull] = useState(item?.match_amount ? toCents(item.match_amount) : 0)
  const [errors, setErrors] = useState<{ name?: string; amount?: string }>({})

  // quem apareceu no extrato nos últimos meses
  const parties = useMemo(() => {
    const since = addDays(today, -LOOK_BACK)
    const type = kind === 'entrada' ? 'receita' : 'despesa'
    const keys = new Set<string>()
    for (const t of data?.transactions ?? []) if (t.type === type && t.date >= since) for (const k of planKeys(t).slice(0, 1)) keys.add(k)
    return Array.from(keys).sort((a, b) => a.localeCompare(b))
  }, [data, kind, today])
  const lastMonths = Array.from({ length: MONTHS_AHEAD }, (_, i) => addMonths(month, i))
  if (until && !lastMonths.includes(until)) lastMonths.unshift(until)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const bad: typeof errors = {}
    if (!name.trim()) bad.name = 'Dê um nome.'
    if (amount <= 0) bad.amount = 'Informe o valor.'
    setErrors(bad)
    if (Object.keys(bad).length > 0) return
    const base = { name: name.trim(), amount: amount / 100, moment }
    const input = kind === 'reserva' ? base : { ...base, match, ...(bill ? { varies, until_month: until || null, debt_id: debtId || null, match_amount: full > 0 ? full / 100 : null } : {}) }
    onClose()
    ;(item ? updatePlanItem(item.id, input) : addPlanItem({ kind, from_month: month, ...input })).then(
      () => toast.success(item ? 'Plano salvo' : 'Entrou no plano'),
      () => undefined,
    )
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field label="Nome" error={errors.name}>
        {(p) => <Input {...p} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" data-autofocus={item ? undefined : true} />}
      </Field>
      <Field label={kind === 'entrada' ? 'Quanto costuma entrar' : bill ? 'Quanto pago por mês' : 'Quanto separar'} error={errors.amount}>
        {(p) => <MoneyInput {...p} large cents={amount} onChange={setAmount} />}
      </Field>
      <Segmented
        aria-label="Quando"
        value={moment}
        onChange={setMoment}
        options={[
          { value: 'salario', label: MOMENT_LABEL.salario },
          { value: 'comissao', label: MOMENT_LABEL.comissao },
        ]}
      />
      {bill && <Checkbox label="O valor muda todo mês" checked={varies} onChange={(e) => setVaries(e.target.checked)} />}

      {kind !== 'reserva' && (
        <div className="flex flex-col gap-1.5">
          <Field label="Como aparece no extrato" hint="É por este nome que o Poupi reconhece o pagamento">
            {(p) => (
              <Select {...p} value="" disabled={match.length >= MAX_KEYS} onChange={(e) => e.target.value && setMatch([...match, e.target.value])}>
                <option value="">Escolher nome</option>
                {parties
                  .filter((k) => !match.includes(k))
                  .map((k) => (
                    <option key={k} value={k}>
                      {prettyBankText(k)}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          {match.length > 0 && (
            <ul className="p-divide">
              {match.map((k) => (
                <li key={k} className="flex min-h-11 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-base">{prettyBankText(k)}</span>
                  <IconButton aria-label={`Tirar ${prettyBankText(k)}`} onClick={() => setMatch(match.filter((x) => x !== k))} className="-mr-2">
                    <X size={18} weight="bold" aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {bill && (
        <>
          <Field label="Último mês">
            {(p) => (
              <Select {...p} value={until} onChange={(e) => setUntil(e.target.value)}>
                <option value="">Sem data para acabar</option>
                {lastMonths.map((m) => (
                  <option key={m} value={m}>
                    {monthTitle(m)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {(data?.debts.length ?? 0) > 0 && (
            <Field label="Abate a dívida">
              {(p) => (
                <Select {...p} value={debtId} onChange={(e) => setDebtId(e.target.value)}>
                  <option value="">Nenhuma</option>
                  {data!.debts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <Field label="Valor que sai da conta" hint="Só se for diferente, como uma conta dividida">
            {(p) => <MoneyInput {...p} cents={full} onChange={setFull} />}
          </Field>
        </>
      )}
      <StickyActions>
        <Button type="submit" size="lg" block>
          {item ? 'Salvar' : 'Colocar no plano'}
        </Button>
      </StickyActions>
    </form>
  )
}
