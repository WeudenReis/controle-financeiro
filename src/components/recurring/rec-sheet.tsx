'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Transaction } from '@/types/finance'
import { useTransactionDetail } from '@/components/transactions/detail-provider'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { fullDate, plural } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { formatBRL } from '@/lib/domain/money'
import type { Recurrence } from '@/lib/domain/types'
import { monthYear } from './rec-rows'
import { scheduleLabel } from './recurring-utils'

interface Props {
  rec: Recurrence | null
  onClose: () => void
}

function Facts({ r }: { r: Recurrence }) {
  const rows: Array<[string, string]> = []
  if (r.kind === 'parcelado' && r.installmentNumber !== null && r.installmentTotal !== null) {
    rows.push(['Parcela', `${r.installmentNumber} de ${r.installmentTotal}`])
    rows.push(['Valor da parcela', formatBRL(r.amount)])
    if (r.remainingAmount !== null) rows.push(['Falta pagar', formatBRL(r.remainingAmount)])
    if (r.endMonth) rows.push(['Termina em', monthYear(r.endMonth)])
  } else {
    rows.push(['Valor médio', formatBRL(r.averageAmount)])
    rows.push(['Último valor', formatBRL(r.amount)])
    rows.push(['Frequência', scheduleLabel(r)])
    rows.push(['Próxima', r.nextDate ? fullDate(r.nextDate) : 'Sem previsão'])
  }
  rows.push(['Categoria', r.category])
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-base">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="text-sm text-p-ink-2">{k}</dt>
          <dd className="font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

// Detalhe de um recorrente: números, histórico (clicar abre o lançamento) e as decisões do dono.
export function RecurringSheet({ rec, onClose }: Props) {
  const { data, setRecurrence } = useSnapshot()
  const detail = useTransactionDetail()
  const [name, setName] = useState('')
  const key = rec?.key
  const label = rec?.label ?? ''
  useEffect(() => setName(label), [key, label])

  const override = data?.recurrence_overrides.find((o) => o.key === rec?.key)

  const history = useMemo(() => {
    if (!data || !rec) return []
    const ids = new Set(rec.transactionIds)
    return data.transactions.filter((t) => ids.has(t.id)).sort((a: Transaction, b: Transaction) => b.date.localeCompare(a.date))
  }, [data, rec])

  if (!rec) return null

  const clean = name.trim()
  const canRename = clean.length > 0 && clean !== rec.label

  function notRecurring() {
    if (!rec) return
    setRecurrence({ key: rec.key, decision: 'nao' }).then(
      () => {
        toast.success('Removido dos recorrentes')
        onClose()
      },
      () => undefined,
    )
  }
  function rename() {
    if (!rec) return
    // renomear grava junto a decisão atual; um detectado vira confirmado ("sim") porque o nome fica guardado nela
    setRecurrence({ key: rec.key, decision: override?.decision ?? 'sim', label: clean }).then(() => toast.success('Nome salvo'), () => undefined)
  }
  function autoDetect() {
    if (!rec) return
    setRecurrence({ key: rec.key, decision: null }).then(() => {
      toast.success('Voltou para a detecção automática')
      onClose()
    }, () => undefined)
  }

  return (
    <Sheet open onClose={onClose} title={rec.label}>
      <div className="flex flex-col gap-6 pb-4">
        <Facts r={rec} />

        <section aria-label="Histórico">
          <h3 className="text-base font-semibold">
            {history.length} {plural(history.length, 'ocorrência', 'ocorrências')}
          </h3>
          <ul className="p-divide -mx-4 mt-2 max-h-[260px] overflow-y-auto border-y border-p-line lg:-mx-6">
            {history.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => detail.open(t.id)} className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-p-surface-2 lg:px-6">
                  <span className="text-base tabular-nums">{fullDate(t.date)}</span>
                  <Money value={t.amount} tone={t.type === 'receita' ? 'in' : 'none'} className="text-base font-medium" />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (canRename) rename()
          }}
        >
          <Field label="Nome na lista" className="min-w-0 flex-1">
            {(p) => <Input {...p} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Button type="submit" variant="secondary" disabled={!canRename}>
            Salvar nome
          </Button>
        </form>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="danger" onClick={notRecurring} className="sm:flex-1">
            Não é recorrente
          </Button>
          {override?.decision === 'sim' && (
            <Button variant="secondary" onClick={autoDetect} className="sm:flex-1">
              Voltar à detecção automática
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  )
}
