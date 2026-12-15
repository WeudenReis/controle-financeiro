'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { MoneyInput } from '@/components/ui/money-input'
import { Card } from '@/components/ui/section'
import { toast } from '@/components/ui/toast'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { fromCents, toCents } from '@/lib/domain/money'
import type { Settings } from '@/types/finance'

// Você: nome e renda mensal. Só monta com o snapshot pronto, então o formulário nasce com os valores certos.
export function ProfileCard({ settings }: { settings: Settings }) {
  const { saveSettings } = useSnapshot()
  const [name, setName] = useState(settings.full_name)
  const [cents, setCents] = useState(toCents(settings.monthly_income))
  const [saving, setSaving] = useState(false)
  const dirty = name.trim() !== settings.full_name || fromCents(cents) !== settings.monthly_income

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    // a ação já avisa o erro sozinha
    await saveSettings({ full_name: name.trim(), monthly_income: fromCents(cents) }).then(() => toast.success('Dados salvos'), () => undefined)
    setSaving(false)
  }

  return (
    <Card title="Você">
      <form onSubmit={save} className="flex flex-col gap-4" noValidate>
        <Field label="Nome">{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" />}</Field>
        <Field label="Renda mensal" hint="Serve de base para a barra do mês e para as metas.">
          {(p) => <MoneyInput {...p} cents={cents} onChange={setCents} />}
        </Field>
        <div>
          <Button type="submit" loading={saving} disabled={!dirty}>
            Salvar
          </Button>
        </div>
      </form>
    </Card>
  )
}
