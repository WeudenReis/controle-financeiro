'use client'

import { ArrowCircleDown, CheckCircle, Circle, CircleHalf, MinusCircle, Wallet } from '@phosphor-icons/react'
import type { PlanItem, PlanMoment } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Money } from '@/components/ui/money'
import { shortDate } from '@/lib/client/format'
import { isSaving } from '@/lib/client/use-snapshot'
import type { PlanLine, PlanSide } from '@/lib/domain/plan'
import { cn } from '@/lib/utils'
import { PlanBar, Swatch } from './plan-bar'
import { MOMENT_LABEL, lineNote } from './plan-utils'

interface Props {
  side: PlanSide
  month: string
  flash: Set<string>
  onOpen: (id: string) => void
  // o círculo: marca ou desmarca na hora
  onToggle: (line: PlanLine) => void
  onCreate: (kind: PlanItem['kind'], moment: PlanMoment) => void
}

export function SideCard({ side, month, flash, onOpen, onToggle, onCreate }: Props) {
  const title = MOMENT_LABEL[side.moment]
  const over = side.left < 0
  const arrived = side.incomes.find((l) => l.date)?.date
  return (
    <section className="p-card flex flex-col" aria-labelledby={`lado-${side.moment}`}>
      <div className="flex flex-col gap-4 p-4 pb-3 lg:p-6 lg:pb-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={`lado-${side.moment}`} className="p-title">
            {title}
          </h2>
          <span className="text-base tabular-nums text-p-ink-2">{side.received && arrived ? `Entrou em ${shortDate(arrived)}` : shortDate(side.payday)}</span>
        </div>
        <p className="flex flex-wrap items-baseline gap-x-2">
          {!over && <Swatch tone="left" />}
          <span className="text-lg text-p-ink-2">{over ? 'Faltam' : 'Sobram'}</span>
          <Money value={Math.abs(side.left)} tone={over ? 'out' : 'none'} className="p-money-m" />
        </p>
        <PlanBar side={side} />
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <Legend tone="paid" label="Pago" value={side.paid} />
          <Legend tone="open" label="A pagar" value={side.toPay} />
        </dl>
      </div>

      <ul className="p-divide border-t border-p-line px-4 pb-1 lg:px-6">
        {side.incomes.map((l) => (
          <Row key={l.item.id} line={l} month={month} flash={flash.has(l.item.id)} onOpen={onOpen} icon={<ArrowCircleDown size={26} weight="fill" className={l.state === 'pago' ? 'text-p-in' : 'text-p-ink-2'} aria-hidden />} />
        ))}
        {side.incomes.length === 0 && (
          <li className="py-2">
            <Button variant="secondary" block onClick={() => onCreate('entrada', side.moment)}>
              Informar quanto entra
            </Button>
          </li>
        )}
        {side.bills.map((l) => (
          <Row key={l.item.id} line={l} month={month} flash={flash.has(l.item.id)} onOpen={onOpen} onToggle={onToggle} />
        ))}
        {side.reserves.map((l) => (
          <Row key={l.item.id} line={l} month={month} onOpen={onOpen} icon={<Wallet size={26} weight="fill" className="text-p-field" aria-hidden />} />
        ))}
      </ul>
    </section>
  )
}

function Legend({ tone, label, value }: { tone: 'paid' | 'open'; label: string; value: number }) {
  return (
    <div className="flex items-center gap-2">
      <Swatch tone={tone} />
      <dt className="text-p-ink-2">{label}</dt>
      <dd>
        <Money value={value} className="font-medium" />
      </dd>
    </div>
  )
}

const STATE = {
  pago: { icon: CheckCircle, weight: 'fill', className: 'text-p-in' },
  parcial: { icon: CircleHalf, weight: 'fill', className: 'text-p-warn' },
  falta: { icon: Circle, weight: 'regular', className: 'text-p-field' },
  pulado: { icon: MinusCircle, weight: 'fill', className: 'text-p-field' },
} as const

interface RowProps {
  line: PlanLine
  month: string
  flash?: boolean
  onOpen: (id: string) => void
  onToggle?: (line: PlanLine) => void
  icon?: React.ReactNode
}

function Row({ line, month, flash, onOpen, onToggle, icon }: RowProps) {
  const { item, state } = line
  const saving = isSaving(item.id)
  const Glyph = STATE[state].icon
  const note = item.kind === 'reserva' ? null : lineNote(line, month)
  const tick = <Glyph key={state} size={28} weight={STATE[state].weight} className={cn('p-anim-pop', STATE[state].className)} aria-hidden />
  // reconhecida pelo banco não se desmarca por engano: o toque abre a conta
  const canToggle = onToggle && (state === 'falta' || line.manual) && !item.debt_id
  return (
    <li className={cn('flex items-center', flash && 'p-anim-flash')}>
      {canToggle ? (
        <button
          type="button"
          disabled={saving}
          aria-pressed={state === 'pago'}
          aria-label={state === 'pago' ? `Desmarcar ${item.name}` : `Marcar ${item.name} como paga`}
          onClick={() => onToggle(line)}
          className="-ml-2 flex h-14 w-11 shrink-0 items-center justify-center rounded-ctl"
        >
          {tick}
        </button>
      ) : (
        <span className="-ml-2 flex h-14 w-11 shrink-0 items-center justify-center">{icon ?? tick}</span>
      )}
      <button type="button" disabled={saving} onClick={() => onOpen(item.id)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-ctl py-2 pl-1 text-left">
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-base', state === 'pulado' ? 'text-p-ink-2 line-through' : 'font-medium')}>{item.name}</span>
          {!canToggle && item.kind !== 'reserva' && state !== 'parcial' && state !== 'pulado' && <span className="sr-only">{item.kind === 'entrada' ? (state === 'pago' ? 'recebida' : 'ainda não chegou') : state === 'pago' ? 'paga' : 'falta pagar'}</span>}
          {note && <span className={cn('block truncate text-sm tabular-nums', state === 'parcial' ? 'text-p-warn' : 'text-p-ink-2')}>{note}</span>}
        </span>
        <Money value={state === 'pago' ? line.paid : line.expected} className={cn('shrink-0 text-base', state === 'pulado' ? 'text-p-ink-2 line-through' : 'font-medium')} />
      </button>
    </li>
  )
}
