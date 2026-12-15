'use client'

import { forwardRef, useEffect, useLayoutEffect, useRef } from 'react'
import { formatBRL } from '@/lib/domain/money'
import { cn } from '@/lib/utils'

interface MoneyInputProps {
  // valor em centavos (inteiro)
  cents: number
  onChange: (cents: number) => void
  id?: string
  large?: boolean
  autoFocus?: boolean
  disabled?: boolean
  className?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  'aria-label'?: string
}

const MAX_DIGITS = 11

// Digita centavos: 1, 2, 5 vira R$ 0,01, R$ 0,12, R$ 1,25. Teclado numérico no celular.
export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  { cents, onChange, large = false, autoFocus, className, ...rest },
  outerRef,
) {
  const inner = useRef<HTMLInputElement | null>(null)

  // foco ao montar (também quando o campo aparece depois da folha já aberta)
  useEffect(() => {
    if (autoFocus) inner.current?.focus({ preventScroll: true })
  }, [autoFocus])

  // o cursor fica sempre no fim (o valor cresce da direita para a esquerda)
  useLayoutEffect(() => {
    const el = inner.current
    if (el && document.activeElement === el) {
      const end = el.value.length
      el.setSelectionRange(end, end)
    }
  }, [cents])

  return (
    <input
      {...rest}
      data-autofocus={autoFocus || undefined}
      ref={(el) => {
        inner.current = el
        if (typeof outerRef === 'function') outerRef(el)
        else if (outerRef) outerRef.current = el
      }}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={formatBRL(cents / 100)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, MAX_DIGITS)
        onChange(digits ? Number(digits) : 0)
      }}
      onFocus={(e) => {
        const el = e.currentTarget
        requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length))
      }}
      className={cn(
        'w-full rounded-ctl border border-p-field bg-p-surface px-3 text-p-ink tabular-nums transition-colors',
        'hover:border-p-ink-2 aria-[invalid=true]:border-p-out disabled:opacity-60',
        large ? 'h-16 font-serif text-[40px] leading-none lg:text-[44px]' : 'h-11',
        className,
      )}
    />
  )
})
