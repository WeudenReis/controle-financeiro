'use client'

import { Eye, EyeSlash } from '@phosphor-icons/react'
import { toggleDiscreet, useDiscreet } from '@/lib/client/discreet'
import { cn } from '@/lib/utils'

// O olho: esconde e mostra os valores neste aparelho.
export function DiscreetToggle({ onSide = false, className }: { onSide?: boolean; className?: string }) {
  const covered = useDiscreet()
  const Ico = covered ? EyeSlash : Eye
  const text = covered ? 'Mostrar valores' : 'Esconder valores'
  return (
    <button
      type="button"
      onClick={toggleDiscreet}
      aria-label={text}
      title={text}
      className={cn(
        'inline-flex h-11 w-11 items-center justify-center rounded-ctl transition-colors',
        onSide ? 'text-p-side-ink-2 hover:bg-p-side-2 hover:text-p-side-ink' : 'text-p-ink-2 hover:bg-p-surface-2 hover:text-p-ink',
        className,
      )}
    >
      <Ico size={22} weight="fill" aria-hidden />
    </button>
  )
}
