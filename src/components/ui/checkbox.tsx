'use client'

import { forwardRef, useId } from 'react'
import { Check } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'

interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label: string
  hint?: string
}

// Caixa de marcar com alvo de 44px. Marcada = quadrado sólido da marca com o visto.
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox({ label, hint, className, ...rest }, ref) {
  const id = useId()
  return (
    <label htmlFor={id} className={cn('flex min-h-[44px] cursor-pointer items-start gap-3 py-2', className)}>
      <input ref={ref} id={id} type="checkbox" className="peer sr-only" {...rest} />
      <span
        aria-hidden
        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-p-field bg-p-surface text-transparent transition-colors peer-checked:border-p-brand peer-checked:bg-p-brand peer-checked:text-p-brand-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-p-brand"
      >
        <Check size={16} weight="bold" />
      </span>
      <span className="min-w-0">
        <span className="block text-base leading-7 text-p-ink">{label}</span>
        {hint && <span className="block text-sm text-p-ink-2">{hint}</span>}
      </span>
    </label>
  )
})
