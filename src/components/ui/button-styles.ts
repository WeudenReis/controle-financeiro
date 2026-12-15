// Classes do botão, sem 'use client': servem também para <Link> com cara de botão em componente de servidor.
import { cn } from '@/lib/utils'

export type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
export type Size = 'md' | 'lg' | 'sm'

const VARIANT: Record<Variant, string> = {
  // sólido da marca com texto contrastante
  primary: 'bg-p-brand text-p-brand-ink hover:bg-p-brand-2 border border-transparent',
  // contorno
  secondary: 'bg-p-surface text-p-ink border border-p-field hover:bg-p-surface-2',
  // perigo: sólido vermelho; texto branco no claro, escuro no escuro (ver --p-out)
  danger: 'bg-p-out text-white dark:text-[#14201a] border border-transparent hover:opacity-90',
  ghost: 'bg-transparent text-p-ink border border-transparent hover:bg-p-surface-2',
}

const SIZE: Record<Size, string> = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-4 text-base',
  lg: 'h-12 px-5 text-lg',
}

// Mesmas classes do botão, para <Link> com cara de botão.
export function buttonClasses({ variant = 'primary', size = 'md', block = false, className }: { variant?: Variant; size?: Size; block?: boolean; className?: string } = {}) {
  return cn(
    'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-ctl font-semibold transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-60',
    VARIANT[variant],
    SIZE[size],
    block && 'w-full',
    className,
  )
}

