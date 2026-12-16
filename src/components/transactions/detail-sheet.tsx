'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Transaction, TransactionNature, TransactionPatch, TransactionStatus, TransactionType } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { MoneyInput } from '@/components/ui/money-input'
import { Segmented } from '@/components/ui/segmented'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { fullDate } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { normalizeDescription } from '@/lib/domain/normalize'
import { CategoryGrid } from './category-grid'
import { PlacePicker, type Place } from '@/components/accounts/place-picker'
import { BadgeList, accountLabel, categoryIcon, CategoryTile, txBadges, txTone } from './tx-parts'

const NATURES: TransactionNature[] = ['comum', 'transferencia', 'fatura', 'investimento', 'estorno', 'ignorada']

function natureLabel(n: TransactionNature, type: TransactionType): string {
  switch (n) {
    case 'comum':
      return type === 'receita' ? 'Contar como ganho' : 'Contar como gasto'
    case 'transferencia':
      return 'Não contar: transferência própria'
    case 'fatura':
      return 'Não contar: pagamento de fatura'
    case 'investimento':
      return 'Não contar: investimento'
    case 'estorno':
      return 'Estorno: abate dos gastos'
    case 'ignorada':
      return 'Não contar: ignorar este lançamento'
  }
}

function NatureSelect({ value, type, onChange }: { value: TransactionNature; type: TransactionType; onChange: (n: TransactionNature) => void }) {
  return (
    <Field label="Como contar">
      {(p) => (
        <Select {...p} value={value} onChange={(e) => onChange(e.target.value as TransactionNature)}>
          {NATURES.map((n) => (
            <option key={n} value={n}>
              {natureLabel(n, type)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  )
}

const STATUS_LABEL: Record<TransactionStatus, string> = { pago: 'Pago', pendente: 'Pendente', agendado: 'Agendado' }

// Folha de detalhe de um lançamento. Manual: edita tudo e apaga. Importado: troca categoria e natureza e marca recorrente.
export function TransactionSheet({ txId, onClose }: { txId: string | null; onClose: () => void }) {
  const { data } = useSnapshot()
  const tx = txId && data ? data.transactions.find((t) => t.id === txId) : undefined

  // apagado em outro aparelho (ou aqui): fecha
  useEffect(() => {
    if (txId && data && !tx) onClose()
  }, [txId, data, tx, onClose])

  return (
    <Sheet open={!!tx} onClose={onClose} title={tx?.source === 'manual' ? 'Lançamento' : 'Detalhe do lançamento'} hideTitle stickyFooter>
      {tx && (tx.source === 'manual' ? <ManualBody key={tx.id} tx={tx} onClose={onClose} /> : <ImportedBody key={tx.id} tx={tx} onClose={onClose} />)}
    </Sheet>
  )
}

function Header({ tx }: { tx: Transaction }) {
  const { data, recurringIds } = useSnapshot()
  const categories = data?.categories ?? []
  return (
    <div className="flex items-start gap-3 pb-4">
      <CategoryTile icon={categoryIcon(categories, tx)} size={44} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-lg font-semibold leading-snug">{tx.description}</p>
        <p className="text-sm text-p-ink-2">
          {tx.category}, {fullDate(tx.date)}
          {data ? `, ${accountLabel(data.accounts, tx, data.wallets)}` : ''}
        </p>
        <BadgeList badges={txBadges(tx, recurringIds)} className="mt-1.5" />
      </div>
      <Money value={tx.amount} tone={txTone(tx)} signed className="p-money-s" />
    </div>
  )
}

// ─────────── importado ───────────

function ImportedBody({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { data, categorize, setRecurrence, recurringIds } = useSnapshot()
  const categories = useMemo(() => (data?.categories ?? []).filter((c) => c.type === tx.type), [data, tx.type])
  const [category, setCategory] = useState(tx.category)
  const [nature, setNature] = useState<TransactionNature>(tx.nature)
  const [similar, setSimilar] = useState(false)

  const key = normalizeDescription(tx.description, tx.merchant)
  const override = data?.recurrence_overrides.find((o) => o.key === key) ?? null
  const isRecurring = recurringIds.has(tx.id) || tx.is_recurring

  const changed = category !== tx.category || nature !== tx.nature

  function save() {
    const input: { category?: string; nature?: TransactionNature; apply_to_similar: boolean } = { apply_to_similar: similar }
    if (category !== tx.category) input.category = category
    if (nature !== tx.nature) input.nature = nature
    onClose()
    categorize(tx.id, input).then(
      () => toast.success(similar ? 'Alteração aplicada aos parecidos' : 'Lançamento atualizado'),
      () => undefined,
    )
  }

  function mark(decision: 'sim' | 'nao' | null) {
    setRecurrence({ key, decision, label: tx.description }).then(
      () => toast.success(decision === 'sim' ? 'Marcado como recorrente' : decision === 'nao' ? 'Marcado como não recorrente' : 'Voltou à detecção automática'),
      () => undefined,
    )
  }

  return (
    <div className="flex flex-col gap-5 pb-[max(env(safe-area-inset-bottom),16px)]">
      <Header tx={tx} />

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Categoria</span>
        <CategoryGrid categories={categories} value={category} onChange={setCategory} />
      </div>

      <NatureSelect value={nature} type={tx.type} onChange={setNature} />

      {changed && (
        <div className="flex flex-col gap-3 rounded-card bg-p-surface-2 p-3">
          <Checkbox label="Aplicar aos parecidos" checked={similar} onChange={(e) => setSimilar(e.target.checked)} />
          <Button onClick={save} block>
            Salvar alteração
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Recorrência</span>
        <Segmented
          aria-label="Este lançamento é recorrente?"
          options={[
            { value: 'sim', label: 'É recorrente' },
            { value: 'nao', label: 'Não é recorrente' },
          ]}
          value={isRecurring ? 'sim' : 'nao'}
          onChange={(v) => mark(v)}
        />
        {override && (
          <button type="button" onClick={() => mark(null)} className="self-start py-2 text-sm font-medium text-p-ink underline underline-offset-4">
            Voltar à detecção automática
          </button>
        )}
      </div>

      {tx.notes && (
        <div>
          <p className="text-sm font-medium">Observação</p>
          <p className="text-base text-p-ink-2">{tx.notes}</p>
        </div>
      )}
    </div>
  )
}

// ─────────── manual ───────────

function ManualBody({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { data, updateTransaction, deleteTransaction } = useSnapshot()
  const [type, setType] = useState<TransactionType>(tx.type)
  const [cents, setCents] = useState(Math.round(tx.amount * 100))
  const [description, setDescription] = useState(tx.description)
  const [category, setCategory] = useState(tx.category)
  const [date, setDate] = useState(tx.date)
  const [status, setStatus] = useState<TransactionStatus>(tx.status)
  const [nature, setNature] = useState<TransactionNature>(tx.nature)
  const [repeat, setRepeat] = useState(tx.is_recurring)
  const [notes, setNotes] = useState(tx.notes ?? '')
  const [place, setPlace] = useState<Place>({ account_id: tx.account_id, wallet_id: tx.wallet_id })
  const [errors, setErrors] = useState<{ amount?: string; description?: string; category?: string }>({})
  const [confirming, setConfirming] = useState(false)

  const categories = useMemo(() => (data?.categories ?? []).filter((c) => c.type === type), [data, type])

  function changeType(next: TransactionType) {
    setType(next)
    if (!(data?.categories ?? []).some((c) => c.type === next && c.name === category)) setCategory(next === 'receita' ? 'Renda extra' : 'Outros')
  }

  function save(e: React.FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (cents <= 0) next.amount = 'Informe o valor.'
    if (!description.trim()) next.description = 'Informe a descrição.'
    if (!category) next.category = 'Escolha uma categoria.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    const patch: TransactionPatch = {}
    if (description.trim() !== tx.description) patch.description = description.trim()
    if (cents / 100 !== tx.amount) patch.amount = cents / 100
    if (type !== tx.type) patch.type = type
    if (category !== tx.category) patch.category = category
    if (date !== tx.date) patch.date = date
    if (status !== tx.status) patch.status = status
    if (nature !== tx.nature) patch.nature = nature
    if (repeat !== tx.is_recurring) patch.is_recurring = repeat
    if ((notes.trim() || null) !== tx.notes) patch.notes = notes.trim() || null
    if (place.wallet_id !== tx.wallet_id) patch.wallet_id = place.wallet_id
    if (place.account_id !== tx.account_id) patch.account_id = place.account_id
    if (Object.keys(patch).length === 0) {
      onClose()
      return
    }
    onClose()
    updateTransaction(tx.id, patch).then(
      () => toast.success('Lançamento atualizado'),
      () => undefined,
    )
  }

  async function remove() {
    onClose()
    deleteTransaction(tx.id).then(
      () => toast.success('Lançamento apagado'),
      () => undefined,
    )
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-5">
      <Segmented
        aria-label="Tipo de lançamento"
        options={[
          { value: 'despesa', label: 'Gasto' },
          { value: 'receita', label: 'Ganho extra' },
        ]}
        value={type}
        onChange={changeType}
      />

      <Field label="Valor" error={errors.amount}>
        {(p) => <MoneyInput {...p} large cents={cents} onChange={setCents} />}
      </Field>

      <Field label="Descrição" error={errors.description}>
        {(p) => <Input {...p} value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} autoComplete="off" />}
      </Field>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Categoria</span>
        <CategoryGrid categories={categories} value={category} onChange={setCategory} />
        {errors.category && (
          <p role="alert" className="text-sm text-p-out">
            {errors.category}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Data">{(p) => <Input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="Situação">
          {(p) => (
            <Select {...p} value={status} onChange={(e) => setStatus(e.target.value as TransactionStatus)}>
              {(Object.keys(STATUS_LABEL) as TransactionStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      {/* o que o banco já trouxe fica na conta em que o banco registrou */}
      {!tx.external_id && <PlacePicker accounts={data?.accounts ?? []} wallets={data?.wallets ?? []} value={place} onChange={setPlace} />}

      <NatureSelect value={nature} type={type} onChange={setNature} />

      <Checkbox label="Repete todo mês" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />

      <Field label="Observação">
        {(p) => <Textarea {...p} rows={2} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" />}
      </Field>

      <StickyActions>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button variant="secondary" onClick={() => setConfirming(true)} className="text-p-out">
            Apagar
          </Button>
          <Button type="submit" size="lg" className="sm:min-w-[160px]">
            Salvar
          </Button>
        </div>
      </StickyActions>

      <ConfirmDialog
        open={confirming}
        title="Apagar este lançamento?"
        message={`${tx.description} sai da lista e das contas do mês. Não dá para desfazer.`}
        confirmLabel="Apagar"
        onConfirm={remove}
        onClose={() => setConfirming(false)}
      />
    </form>
  )
}
