'use client'

import { forwardRef } from 'react'
import { CircleNotch } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { buttonClasses, type Size, type Variant } from './button-styles'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  block?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, block = false, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, block, className })}
      {...rest}
    >
      {loading && <CircleNotch size={18} weight="bold" className="animate-spin" aria-hidden />}
      {children}
    </button>
  )
})

export interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  // obrigatório: ícone sozinho sempre tem nome
  'aria-label': string
  variant?: 'ghost' | 'secondary' | 'primary'
  size?: 'md' | 'sm'
}

// Alvo de toque de 44x44 (40 no tamanho pequeno, usado só no computador).
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { variant = 'ghost', size = 'md', className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-ctl transition-colors disabled:cursor-not-allowed disabled:opacity-60',
        size === 'md' ? 'h-11 w-11' : 'h-9 w-9',
        variant === 'ghost' && 'text-p-ink-2 hover:bg-p-surface-2 hover:text-p-ink',
        variant === 'secondary' && 'border border-p-field bg-p-surface text-p-ink hover:bg-p-surface-2',
        variant === 'primary' && 'bg-p-brand text-p-brand-ink hover:bg-p-brand-2',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
})
