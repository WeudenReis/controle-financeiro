'use client'

import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import { Button, IconButton } from '@/components/ui/button'
import { monthName, monthTitle } from '@/lib/client/format'
import { cn } from '@/lib/utils'

interface MonthSwitchProps {
  month: string
  // mês de hoje: não avança além dele
  current: string
  // mês mais antigo com lançamento: não volta além dele
  earliest: string
  // último mês que dá para ver; sem ele, para no mês de hoje
  latest?: string
  label?: string
  onChange: (month: string) => void
  className?: string
}

function shift(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

// Seletor de mês: anterior, seguinte e voltar para o mês atual.
export function MonthSwitch({ month, current, earliest, latest = current, label = 'Mês da análise', onChange, className }: MonthSwitchProps) {
  const atEnd = month >= latest
  const atStart = month <= earliest
  return (
    <nav aria-label={label} className={cn('flex flex-wrap items-center gap-2', className)}>
      {month !== current && (
        <Button variant="ghost" onClick={() => onChange(current)} className="order-last w-full lg:order-first lg:w-auto">
          Voltar para {monthName(current)}
        </Button>
      )}
      <div className="flex w-full items-center gap-1 lg:w-auto">
        <IconButton variant="secondary" aria-label="Mês anterior" disabled={atStart} onClick={() => onChange(shift(month, -1))}>
          <CaretLeft size={20} weight="bold" aria-hidden />
        </IconButton>
        <p aria-live="polite" className="min-w-[10.5rem] flex-1 px-2 text-center text-lg font-semibold lg:flex-none">
          {monthTitle(month)}
        </p>
        <IconButton variant="secondary" aria-label="Mês seguinte" disabled={atEnd} onClick={() => onChange(shift(month, 1))}>
          <CaretRight size={20} weight="bold" aria-hidden />
        </IconButton>
      </div>
    </nav>
  )
}
