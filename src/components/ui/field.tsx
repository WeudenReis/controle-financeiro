'use client'

import { forwardRef, useId } from 'react'
import { cn } from '@/lib/utils'

// Rótulo + controle + ajuda/erro. O controle recebe id e aria-* pelo render prop.
interface FieldProps {
  label: string
  hint?: string
  error?: string | null
  className?: string
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => React.ReactNode
}

export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId()
  const descId = error || hint ? `${id}-d` : undefined
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-p-ink">
        {label}
      </label>
      {children({ id, 'aria-describedby': descId, 'aria-invalid': error ? true : undefined })}
      {error ? (
        <p id={descId} role="alert" className="text-sm text-p-out">
          {error}
        </p>
      ) : hint ? (
        <p id={descId} className="text-sm text-p-ink-2">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

const CONTROL =
  'w-full rounded-ctl border bg-p-surface px-3 text-p-ink transition-colors placeholder:text-p-ink-2 ' +
  'border-p-field hover:border-p-ink-2 disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-p-out'

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cn(CONTROL, 'h-11', className)} {...rest} />
})

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, rows = 3, ...rest },
  ref,
) {
  return <textarea ref={ref} rows={rows} className={cn(CONTROL, 'resize-none py-2.5', className)} {...rest} />
})

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} className={cn(CONTROL, 'h-11 pr-8', className)} {...rest}>
      {children}
    </select>
  )
})
