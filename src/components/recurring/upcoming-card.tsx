'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Money } from '@/components/ui/money'
import { dayHeading } from '@/lib/client/format'
import { toCents, fromCents } from '@/lib/domain/money'
import type { UpcomingCharge } from '@/lib/domain/types'
import { useMedia } from './use-media'

// Linha do tempo dos próximos 30 dias: uma data por vez, com o que deve cair nela.
export function UpcomingCard({ items, today }: { items: UpcomingCharge[]; today: string }) {
  const narrow = useMedia('(max-width: 1023px)')
  const [all, setAll] = useState(false)
  const limit = narrow ? 5 : 8
  const shown = all ? items : items.slice(0, limit)

  const groups = useMemo(() => {
    const out: Array<{ date: string; rows: UpcomingCharge[] }> = []
    for (const u of shown) {
      const last = out[out.length - 1]
      if (last && last.date === u.date) last.rows.push(u)
      else out.push({ date: u.date, rows: [u] })
    }
    return out
  }, [shown])

  const out = fromCents(items.filter((i) => i.type === 'despesa').reduce((s, i) => s + toCents(i.amount), 0))
  const inc = fromCents(items.filter((i) => i.type === 'receita').reduce((s, i) => s + toCents(i.amount), 0))

  if (items.length === 0) return <p className="py-3 text-base text-p-ink-2">Nada previsto para os próximos 30 dias.</p>
  return (
    <div>
      <ol className="ml-1.5 border-l border-p-field pl-5">
        {groups.map((g) => (
          <li key={g.date} className="relative pb-4 last:pb-1">
            <span aria-hidden className="absolute -left-[26px] top-[7px] h-2.5 w-2.5 rounded-pill bg-p-brand ring-4 ring-p-surface" />
            <p className="text-sm font-medium text-p-ink-2">{dayHeading(g.date, today)}</p>
            <ul className="mt-1 flex flex-col gap-1.5">
              {g.rows.map((r) => (
                <li key={`${r.key}-${r.date}`} className="flex items-baseline justify-between gap-3 text-base">
                  <span className="min-w-0 truncate">{r.label}</span>
                  <Money value={r.amount} tone={r.type === 'receita' ? 'in' : 'none'} signed={r.type === 'receita'} className="shrink-0 font-medium" />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {items.length > limit && (
        <Button variant="ghost" block onClick={() => setAll((v) => !v)} aria-expanded={all} className="mt-1">
          {all ? 'Mostrar menos' : `Ver todos (${items.length})`}
        </Button>
      )}
      <p className="mt-3 border-t border-p-line pt-3 text-base text-p-ink-2">
        Saem <Money value={out} className="font-semibold text-p-ink" />
        {inc > 0 && (
          <>
            {' '}
            e entram <Money value={inc} className="font-semibold text-p-ink" />
          </>
        )}{' '}
        nos próximos 30 dias.
      </p>
    </div>
  )
}
