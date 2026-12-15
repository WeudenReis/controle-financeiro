'use client'

import { useState } from 'react'
import { Check } from '@phosphor-icons/react'
import type { BoardCard, BoardColumn, CardLabel, Goal } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/field'
import { MoneyInput } from '@/components/ui/money-input'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { toCents } from '@/lib/domain/money'
import { cn } from '@/lib/utils'
import { LABELS } from './labels'

interface Props {
  card: BoardCard | null
  columns: BoardColumn[]
  goals: Goal[]
  onClose: () => void
}

export function CardSheet({ card, columns, goals, onClose }: Props) {
  return (
    <Sheet open={!!card} onClose={onClose} title="Cartão" stickyFooter>
      {card && <CardForm key={card.id} card={card} columns={columns} goals={goals} onClose={onClose} />}
    </Sheet>
  )
}

function CardForm({ card, columns, goals, onClose }: { card: BoardCard; columns: BoardColumn[]; goals: Goal[]; onClose: () => void }) {
  const { updateCard, deleteCard } = useSnapshot()
  const [title, setTitle] = useState(card.title)
  const [notes, setNotes] = useState(card.notes ?? '')
  const [cents, setCents] = useState(card.amount !== null ? toCents(card.amount) : 0)
  const [date, setDate] = useState(card.due_date ?? '')
  const [label, setLabel] = useState<CardLabel | null>(card.label)
  const [goalId, setGoalId] = useState(card.goal_id ?? '')
  const [columnId, setColumnId] = useState(card.column_id)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  // metas ativas (e a que já está ligada, mesmo se arquivada)
  const options = goals.filter((g) => !g.archived_at || g.id === card.goal_id)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) {
      setError('Escreva um título.')
      return
    }
    const patch: Parameters<typeof updateCard>[1] = {
      title: title.trim(),
      notes: notes.trim() || null,
      amount: cents > 0 ? cents / 100 : null,
      due_date: date || null,
      label,
      goal_id: goalId || null,
    }
    if (columnId !== card.column_id) {
      patch.column_id = columnId
      const target = columns.find((c) => c.id === columnId)
      patch.position = (target?.cards.reduce((m, c) => Math.max(m, c.position), 0) ?? 0) + 1
    }
    onClose()
    updateCard(card.id, patch).then(
      () => toast.success('Cartão salvo'),
      () => undefined,
    )
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field label="Título" error={error}>
        {(p) => <Input {...p} value={title} maxLength={160} onChange={(e) => { setTitle(e.target.value); setError(null) }} autoComplete="off" />}
      </Field>

      <Field label="Anotação">
        {(p) => <Textarea {...p} rows={6} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} placeholder="Detalhes, links, o que falta decidir" />}
      </Field>

      <Field label="Valor" hint="Opcional. Deixe em zero para não mostrar.">
        {(p) => <MoneyInput {...p} cents={cents} onChange={setCents} />}
      </Field>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="card-date" className="text-sm font-medium">
            Data
          </label>
          {date && (
            <button type="button" onClick={() => setDate('')} className="-my-3 min-h-[44px] px-1 text-sm font-medium underline underline-offset-4">
              Limpar data
            </button>
          )}
        </div>
        <Input id="card-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>

      <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Cor do cartão">
        <span className="text-sm font-medium">Cor</span>
        <div className="flex flex-wrap items-center gap-1">
          {LABELS.map((l) => {
            const on = label === l.value
            return (
              <button
                key={l.value}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={l.name}
                title={l.name}
                onClick={() => setLabel(l.value)}
                className="flex h-11 w-11 items-center justify-center rounded-pill"
              >
                <span className={cn('flex h-7 w-7 items-center justify-center rounded-pill text-p-bg', l.bg, on && 'ring-2 ring-p-ink ring-offset-2 ring-offset-p-surface')}>
                  {on && <Check size={16} weight="bold" aria-hidden />}
                </span>
              </button>
            )
          })}
          <button
            type="button"
            role="radio"
            aria-checked={label === null}
            onClick={() => setLabel(null)}
            className={cn('ml-1 h-11 rounded-pill border px-4 text-base font-medium', label === null ? 'border-transparent bg-p-brand text-p-brand-ink' : 'border-p-field bg-p-surface text-p-ink hover:bg-p-surface-2')}
          >
            Sem cor
          </button>
        </div>
      </div>

      <Field label="Meta ligada">
        {(p) => (
          <Select {...p} value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">Nenhuma</option>
            {options.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Field label="Coluna">
        {(p) => (
          <Select {...p} value={columnId} onChange={(e) => setColumnId(e.target.value)}>
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <StickyActions className="flex gap-2">
        <Button variant="secondary" className="border-p-out text-p-out" onClick={() => setDeleting(true)}>
          Apagar
        </Button>
        <Button type="submit" size="md" className="flex-1">
          Salvar cartão
        </Button>
      </StickyActions>

      <ConfirmDialog
        open={deleting}
        title="Apagar este cartão?"
        message={`O cartão "${card.title}" some do quadro. Isso não pode ser desfeito.`}
        confirmLabel="Apagar cartão"
        onClose={() => setDeleting(false)}
        onConfirm={() => {
          setDeleting(false)
          onClose()
          deleteCard(card.id).then(
            () => toast.success('Cartão apagado'),
            () => undefined,
          )
        }}
      />
    </form>
  )
}
