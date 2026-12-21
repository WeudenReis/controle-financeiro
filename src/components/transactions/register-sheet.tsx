'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, NotePencil } from '@phosphor-icons/react'
import type { TransactionType } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input, Textarea } from '@/components/ui/field'
import { MoneyInput } from '@/components/ui/money-input'
import { Segmented } from '@/components/ui/segmented'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { todayBR } from '@/lib/domain/dates'
import { NO_PLACE, PlacePicker, type Place } from '@/components/accounts/place-picker'
import { CategoryGrid } from './category-grid'

export type RegisterStart = 'choose' | TransactionType

export interface RegisterPrefill {
  walletId?: string
  // em reais
  amount?: number
  category?: string
  description?: string
}

const TYPE_OPTIONS = [
  { value: 'despesa' as const, label: 'Gasto' },
  { value: 'receita' as const, label: 'Ganho extra' },
]

const EXTRA_INCOME = 'Renda extra'

// Folha "Registrar": usada pelo "+" do celular, pelo botão do Início e pelo de Lançamentos.
// Abre já no tipo certo (ou com a escolha Gasto / Ganho extra, vinda do "+").
export function RegisterSheet({ open, start, prefill, onClose }: { open: boolean; start: RegisterStart; prefill?: RegisterPrefill; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Registrar" stickyFooter>
      {/* o corpo só monta aberto: o formulário começa limpo a cada vez */}
      <RegisterBody start={start} prefill={prefill} onClose={onClose} />
    </Sheet>
  )
}

function RegisterBody({ start, prefill, onClose }: { start: RegisterStart; prefill?: RegisterPrefill; onClose: () => void }) {
  const [step, setStep] = useState<RegisterStart>(start)
  const router = useRouter()
  if (step === 'choose') {
    return (
      <div className="grid gap-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <button
          type="button"
          onClick={() => setStep('despesa')}
          className="flex min-h-[88px] items-center gap-4 rounded-card bg-p-brand px-5 text-left text-p-brand-ink transition-colors hover:bg-p-brand-2"
        >
          <ArrowUpRight size={32} weight="fill" aria-hidden />
          <span>
            <span className="block text-lg font-semibold">Gasto</span>
            <span className="block text-sm">Dinheiro que saiu</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setStep('receita')}
          className="flex min-h-[88px] items-center gap-4 rounded-card border border-p-field bg-p-surface px-5 text-left transition-colors hover:bg-p-surface-2"
        >
          <ArrowDownLeft size={32} weight="fill" aria-hidden />
          <span>
            <span className="block text-lg font-semibold">Ganho extra</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            onClose()
            router.push('/notes?nova=1', { scroll: false })
          }}
          className="flex min-h-[64px] items-center gap-4 rounded-card border border-p-field bg-p-surface px-5 text-left transition-colors hover:bg-p-surface-2"
        >
          <NotePencil size={32} weight="fill" aria-hidden />
          <span className="text-lg font-semibold">Nota</span>
        </button>
      </div>
    )
  }
  return <RegisterForm initialType={step} prefill={prefill} onClose={onClose} />
}

function RegisterForm({ initialType, prefill, onClose }: { initialType: TransactionType; prefill?: RegisterPrefill; onClose: () => void }) {
  const { data, addTransaction } = useSnapshot()
  const [type, setType] = useState<TransactionType>(initialType)
  const [cents, setCents] = useState(prefill?.amount ? Math.round(prefill.amount * 100) : 0)
  const [description, setDescription] = useState(prefill?.description ?? '')
  const [category, setCategory] = useState(prefill?.category ?? (initialType === 'receita' ? EXTRA_INCOME : ''))
  const [place, setPlace] = useState<Place>(prefill?.walletId ? { account_id: null, wallet_id: prefill.walletId } : NO_PLACE)
  const [date, setDate] = useState(todayBR())
  const [repeat, setRepeat] = useState(false)
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<{ amount?: string; category?: string; date?: string }>({})

  const categories = useMemo(() => (data?.categories ?? []).filter((c) => c.type === type), [data, type])

  function changeType(next: TransactionType) {
    setType(next)
    setCategory(next === 'receita' ? EXTRA_INCOME : '')
    setErrors({})
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (cents <= 0) next.amount = 'Informe o valor.'
    if (!category) next.category = 'Escolha uma categoria.'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) next.date = 'Informe a data.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    const label = type === 'despesa' ? 'Gasto registrado' : 'Ganho registrado'
    // fecha na hora: a linha aparece pela atualização otimista; se o servidor recusar, o aviso de erro explica
    onClose()
    addTransaction({
      description: description.trim() || category,
      amount: cents / 100,
      type,
      category,
      date,
      status: date > todayBR() ? 'agendado' : 'pago',
      notes: notes.trim() || null,
      is_recurring: repeat,
      ...place,
    }).then(
      () => toast.success(label),
      () => undefined, // a ação já mostrou o erro
    )
  }

  const verb = type === 'despesa' ? 'Registrar gasto' : 'Registrar ganho'

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Segmented aria-label="Tipo de lançamento" options={TYPE_OPTIONS} value={type} onChange={changeType} />

      <Field label="Valor" error={errors.amount}>
        {(p) => <MoneyInput {...p} large autoFocus cents={cents} onChange={setCents} />}
      </Field>

      <PlacePicker accounts={data?.accounts ?? []} wallets={data?.wallets ?? []} value={place} onChange={setPlace} />

      <Field label="Descrição (opcional)">
        {(p) => <Input {...p} value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} placeholder={type === 'despesa' ? 'Ex.: Mercado do mês' : 'Ex.: Venda de um item'} autoComplete="off" />}
      </Field>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Categoria</span>
        {data ? <CategoryGrid categories={categories} value={category} onChange={(c) => { setCategory(c); setErrors((x) => ({ ...x, category: undefined })) }} /> : <Skeleton className="h-40" />}
        {errors.category && (
          <p role="alert" className="text-sm text-p-out">
            {errors.category}
          </p>
        )}
      </div>

      <Field label="Data" error={errors.date}>
        {(p) => <Input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
      </Field>

      <Checkbox label="Repete todo mês" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />

      <Field label="Observação">
        {(p) => <Textarea {...p} rows={2} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" />}
      </Field>

      <StickyActions>
        <Button type="submit" size="lg" block>
          {verb}
        </Button>
      </StickyActions>
    </form>
  )
}
