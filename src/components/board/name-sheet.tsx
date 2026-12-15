'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { Sheet } from '@/components/ui/sheet'

interface Props {
  open: boolean
  title: string
  label: string
  initial?: string
  confirmLabel: string
  onSubmit: (name: string) => void
  onClose: () => void
}

// Folha pequena para dar nome a algo (quadro novo, renomear quadro)
export function NameSheet({ open, title, label, initial = '', confirmLabel, onSubmit, onClose }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title={title} size="sm">
      <NameForm label={label} initial={initial} confirmLabel={confirmLabel} onSubmit={onSubmit} />
    </Sheet>
  )
}

function NameForm({ label, initial, confirmLabel, onSubmit }: { label: string; initial: string; confirmLabel: string; onSubmit: (n: string) => void }) {
  const [v, setV] = useState(initial)
  const [err, setErr] = useState<string | null>(null)
  return (
    <form
      noValidate
      className="flex flex-col gap-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!v.trim()) return setErr('Escreva um nome.')
        onSubmit(v.trim())
      }}
    >
      <Field label={label} error={err}>
        {(p) => <Input {...p} data-autofocus value={v} maxLength={80} autoComplete="off" onChange={(e) => { setV(e.target.value); setErr(null) }} onFocus={(e) => e.currentTarget.select()} />}
      </Field>
      <Button type="submit" size="lg" block>
        {confirmLabel}
      </Button>
    </form>
  )
}
