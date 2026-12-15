'use client'

import type { Category } from '@/types/finance'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

interface CategoryGridProps {
  categories: Category[]
  value: string
  onChange: (name: string) => void
  'aria-label'?: string
}

// Grade de ícones para escolher a categoria. A escolhida é sólida da marca, com ícone cheio.
export function CategoryGrid({ categories, value, onChange, ...rest }: CategoryGridProps) {
  return (
    <div role="group" aria-label={rest['aria-label'] ?? 'Categoria'} className="grid grid-cols-4 gap-2 lg:grid-cols-5">
      {categories.map((c) => {
        const on = c.name === value
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(c.name)}
            className={cn(
              'flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-ctl px-1 py-2 text-center transition-colors',
              on ? 'bg-p-brand text-p-brand-ink' : 'bg-p-surface-2 text-p-ink hover:bg-p-line',
            )}
          >
            <Icon name={c.icon} size={22} weight={on ? 'fill' : 'regular'} />
            <span className="line-clamp-2 text-xs font-medium leading-tight">{c.name}</span>
          </button>
        )
      })}
    </div>
  )
}
