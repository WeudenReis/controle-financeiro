'use client'

import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import { pageWindow } from '@/lib/client/paging'
import { IconButton } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface PaginationProps {
  page: number // começa em 1
  pageSize: number
  total: number
  onChange: (page: number) => void
  // nome do que está sendo contado, no plural (ex.: "lançamentos")
  label: string
}

// Páginas numeradas. No celular ficam só as setas e "Página 2 de 34" (os números não caberiam com alvo de toque decente).
export function Pagination({ page, pageSize, total, onChange, label }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  const first = (page - 1) * pageSize + 1
  const last = Math.min(total, page * pageSize)
  return (
    <nav aria-label={`Páginas de ${label}`} className="flex flex-wrap items-center justify-between gap-3 py-1">
      <p className="text-base text-p-ink-2 max-sm:sr-only" aria-live="polite">
        {first} a {last} de {total} {label}
      </p>
      <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-between">
        <IconButton variant="secondary" aria-label="Página anterior" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <CaretLeft size={20} weight="bold" aria-hidden />
        </IconButton>
        <p className="text-base font-medium sm:hidden">
          Página {page} de {pages}
        </p>
        <ul className="hidden items-center gap-1 sm:flex">
          {pageWindow(page, pages).map((p, i) =>
            p === null ? (
              <li key={`vao-${i}`} aria-hidden className="w-6 text-center text-p-ink-2">
                …
              </li>
            ) : (
              <li key={p}>
                <button
                  type="button"
                  aria-label={`Página ${p}`}
                  aria-current={p === page ? 'page' : undefined}
                  onClick={() => onChange(p)}
                  className={cn(
                    'h-11 min-w-11 rounded-ctl px-2 text-base font-medium tabular-nums transition-colors lg:h-10 lg:min-w-10',
                    p === page ? 'bg-p-brand text-p-brand-ink' : 'text-p-ink hover:bg-p-surface-2',
                  )}
                >
                  {p}
                </button>
              </li>
            ),
          )}
        </ul>
        <IconButton variant="secondary" aria-label="Próxima página" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          <CaretRight size={20} weight="bold" aria-hidden />
        </IconButton>
      </div>
    </nav>
  )
}
