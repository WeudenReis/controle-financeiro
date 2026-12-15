'use client'

import type { Period } from '@/lib/domain/search'
import { Input } from '@/components/ui/field'

// Duas datas (de, até). Cada uma é opcional; escolher "de" depois de "até" leva "até" junto.
export function DateRange({ value, onChange, max }: { value: Period; onChange: (p: Period) => void; max?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Período">
      <label className="flex min-w-[150px] flex-1 items-center gap-2 text-base text-p-ink-2">
        De
        <Input
          type="date"
          value={value.from ?? ''}
          max={max}
          onChange={(e) => {
            const from = e.target.value || null
            onChange({ from, to: from && value.to && value.to < from ? from : value.to })
          }}
        />
      </label>
      <label className="flex min-w-[150px] flex-1 items-center gap-2 text-base text-p-ink-2">
        Até
        <Input
          type="date"
          value={value.to ?? ''}
          min={value.from ?? undefined}
          max={max}
          onChange={(e) => {
            const to = e.target.value || null
            onChange({ from: to && value.from && value.from > to ? to : value.from, to })
          }}
        />
      </label>
    </div>
  )
}
