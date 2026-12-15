'use client'

import { useState } from 'react'
import type { Category, TransactionType } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Input } from '@/components/ui/field'
import { IconPicker } from '@/components/ui/icon-picker'
import { MoneyInput } from '@/components/ui/money-input'
import { Sheet, StickyActions } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { toCents, fromCents } from '@/lib/domain/money'
import { fold } from '@/lib/domain/normalize'
import { useSnapshot } from '@/lib/client/use-snapshot'

interface CategorySheetProps {
  // categoria aberta para editar; null = criando uma nova do tipo `type`
  category: Category | null
  type: TransactionType
  // limite atual em reais (gastos)
  limit: number | null
  // quantos lançamentos usam esta categoria (para o aviso de apagar)
  usage: number
  existing: Category[]
  onClose: () => void
}

const PROTECTED = 'Outros'

// Folha de uma categoria: nome, ícone, limite mensal (gastos) e apagar. Só monta aberta, então o formulário nasce limpo.
export function CategorySheet({ category, type, limit, usage, existing, onClose }: CategorySheetProps) {
  const { addCategory, updateCategory, deleteCategory, setBudget } = useSnapshot()
  const creating = category === null
  const locked = category?.name === PROTECTED
  const expense = type === 'despesa'

  const [name, setName] = useState(category?.name ?? '')
  const [icon, setIcon] = useState(category?.icon ?? 'Tag')
  const [limitCents, setLimitCents] = useState(limit ? toCents(limit) : 0)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState(false)

  async function save() {
    const clean = name.trim()
    if (!clean) {
      setError('Informe o nome da categoria.')
      return
    }
    const clash = existing.some((c) => c.type === type && c.id !== category?.id && fold(c.name) === fold(clean))
    if (clash) {
      setError('Já existe uma categoria com esse nome.')
      return
    }
    setError(null)
    setSaving(true)
    try {
      let finalName = category?.name ?? clean
      if (creating) {
        const made = await addCategory({ name: clean, type, icon })
        finalName = made.name
        toast.success('Categoria criada')
      } else if (!locked && (clean !== category.name || icon !== category.icon)) {
        const patch: { name?: string; icon?: string } = {}
        if (clean !== category.name) patch.name = clean
        if (icon !== category.icon) patch.icon = icon
        const saved = await updateCategory(category.id, patch)
        finalName = saved.name
        toast.success('Categoria salva')
      }
      if (expense) {
        const before = limit ? toCents(limit) : 0
        if (limitCents !== before || (creating && limitCents > 0)) {
          await setBudget(finalName, fromCents(limitCents))
          if (!creating && finalName === category?.name) toast.success(limitCents > 0 ? 'Limite salvo' : 'Limite removido')
        }
      }
      onClose()
    } catch {
      // o aviso do erro já apareceu (toast); a folha continua aberta para corrigir
      setSaving(false)
    }
  }

  async function remove() {
    if (!category) return
    try {
      await deleteCategory(category.id)
      toast.success('Categoria apagada')
      setConfirming(false)
      onClose()
    } catch {
      setConfirming(false)
    }
  }

  const title = creating ? (expense ? 'Nova categoria de gasto' : 'Nova categoria de recebido') : category.name

  return (
    <>
      <Sheet open onClose={onClose} title={title} stickyFooter>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
          noValidate
        >
          <Field label="Nome" error={error}>
            {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} disabled={locked} autoComplete="off" data-autofocus={locked ? undefined : true} />}
          </Field>

          {!locked && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Ícone</span>
              <IconPicker value={icon} onChange={setIcon} />
            </div>
          )}

          {expense && (
            <Field label="Limite mensal" hint="Deixe em zero para não ter limite.">
              {(p) => <MoneyInput {...p} cents={limitCents} onChange={setLimitCents} />}
            </Field>
          )}

          <StickyActions>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              {!creating && !locked ? (
                <Button variant="danger" onClick={() => setConfirming(true)} disabled={saving}>
                  Apagar
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" loading={saving}>
                {creating ? 'Criar categoria' : 'Salvar'}
              </Button>
            </div>
          </StickyActions>
        </form>
      </Sheet>

      <ConfirmDialog
        open={confirming}
        title={`Apagar ${category?.name ?? ''}?`}
        message={
          usage > 0
            ? `${usage} ${usage === 1 ? 'lançamento vai' : 'lançamentos vão'} para Outros${expense ? ' e o limite desta categoria some' : ''}.`
            : `Nenhum lançamento usa esta categoria${expense ? ' e o limite dela some' : ''}.`
        }
        confirmLabel="Apagar categoria"
        onConfirm={remove}
        onClose={() => setConfirming(false)}
      />
    </>
  )
}
