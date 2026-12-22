'use client'

import { useState } from 'react'
import { CheckCircle, Copy } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'

// Peças dos passo a passo do iPhone (Atalho e widget)

export function CopyButton({ label, value, children = 'Copiar', failed = 'Não deu para copiar. Tente de novo.', variant = 'secondary' }: { label: string; value: string; children?: string; failed?: string; variant?: 'primary' | 'secondary' }) {
  const [done, setDone] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setDone(true)
      setTimeout(() => setDone(false), 2000)
    } catch {
      toast.error(failed)
    }
  }
  return (
    <Button variant={variant} onClick={copy} aria-label={done ? 'Copiado' : `Copiar ${label}`} className="shrink-0">
      {done ? <CheckCircle size={18} weight="fill" aria-hidden /> : <Copy size={18} weight="fill" aria-hidden />}
      {done ? 'Copiado' : children}
    </Button>
  )
}

export function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-2 flex items-center gap-2 rounded-ctl bg-p-surface-2 p-2 pl-3">
      <span className="min-w-0 flex-1 select-all break-all text-sm">{value}</span>
      <CopyButton label={label} value={value} failed="Não deu para copiar. Segure o texto para copiar à mão." />
    </div>
  )
}

export function Steps({ steps }: { steps: React.ReactNode[] }) {
  return (
    <ol className="flex flex-col gap-4">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3">
          <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-pill bg-p-brand text-sm font-semibold text-p-brand-ink">
            {i + 1}
          </span>
          <div className="min-w-0 flex-1 pt-0.5 text-base text-p-ink-2">{s}</div>
        </li>
      ))}
    </ol>
  )
}
