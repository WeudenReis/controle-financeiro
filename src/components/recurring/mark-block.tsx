'use client'

import { useDeferredValue, useState } from 'react'
import { CaretDown, MagnifyingGlass } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { toast } from '@/components/ui/toast'
import { shortDate } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { fold } from '@/lib/domain/normalize'
import { cn } from '@/lib/utils'
import type { Candidate } from './recurring-utils'

const SHOW = 12

// "Marcar outro gasto como recorrente": o lado do que NÃO foi detectado, com busca e o botão É recorrente.
export function MarkBlock({ candidates, defaultOpen }: { candidates: Candidate[]; defaultOpen: boolean }) {
  const { setRecurrence } = useSnapshot()
  const [open, setOpen] = useState(defaultOpen)
  const [q, setQ] = useState('')
  const dq = useDeferredValue(q)
  const query = fold(dq.trim())
  const list = candidates.filter((c) => !query || fold(`${c.name} ${c.key}`).includes(query))

  function mark(c: Candidate) {
    setRecurrence({ key: c.key, decision: 'sim' }).then(() => toast.success('Marcado como recorrente'), () => undefined)
  }

  return (
    <section className="p-card">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="marcar-recorrente"
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-card px-4 py-3 text-left lg:px-5"
      >
        <span>
          <span className="block text-xl font-semibold">Marcar outro gasto como recorrente</span>
          <span className="block text-base text-p-ink-2">Gastos dos últimos 3 meses que não foram detectados como recorrentes.</span>
        </span>
        <CaretDown size={20} aria-hidden className={cn('shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id="marcar-recorrente" className="border-t border-p-line px-4 pb-4 pt-3 lg:px-5">
          <div className="relative">
            <MagnifyingGlass size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-p-ink-2" />
            <Input aria-label="Buscar gasto" placeholder="Buscar pelo nome" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
          </div>
          {list.length === 0 ? (
            <p className="py-4 text-base text-p-ink-2">{query ? 'Nenhum gasto com esse nome nos últimos 3 meses.' : 'Nada de novo para marcar nos últimos 3 meses.'}</p>
          ) : (
            <ul className="p-divide mt-2">
              {list.slice(0, SHOW).map((c) => (
                <li key={`${c.type}|${c.key}`} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-medium">{c.name}</span>
                    <span className="block text-sm text-p-ink-2">
                      {c.count} {c.count === 1 ? 'vez' : 'vezes'}, última em {shortDate(c.lastDate)}
                    </span>
                  </span>
                  <Money value={c.total} tone={c.type === 'receita' ? 'in' : 'none'} className="shrink-0 text-base font-medium" />
                  <Button variant="secondary" onClick={() => mark(c)} aria-label={`É recorrente: ${c.name}`}>
                    É recorrente
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {list.length > SHOW && <p className="pt-2 text-sm text-p-ink-2">Mostrando {SHOW} de {list.length}. Use a busca para achar os outros.</p>}
        </div>
      )}
    </section>
  )
}
