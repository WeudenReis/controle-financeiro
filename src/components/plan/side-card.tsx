'use client'

import { ArrowCircleDown, ArrowCircleUp, Bank, CaretRight, CheckCircle, Circle, CircleHalf, MinusCircle, PiggyBank, Wallet, WarningCircle } from '@phosphor-icons/react'
import type { PlanItem, PlanMoment } from '@/types/finance'
import { Button } from '@/components/ui/button'
import { Money } from '@/components/ui/money'
import { shortDate } from '@/lib/client/format'
import { isSaving } from '@/lib/client/use-snapshot'
import { planFate, type PlanLine, type PlanMonth, type PlanSide } from '@/lib/domain/plan'
import { cn } from '@/lib/utils'
import { PlanBar, Swatch } from './plan-bar'
import { MOMENT_LABEL, lineNote, savingStatus, waitsCommission } from './plan-utils'

interface Props {
  side: PlanSide
  view: PlanMonth
  today: string
  flash: Set<string>
  onOpen: (id: string) => void
  // o círculo: marca ou desmarca na hora
  onToggle: (line: PlanLine) => void
  onCreate: (kind: PlanItem['kind'], moment: PlanMoment) => void
  onSaving: () => void
}

export function SideCard({ side, view, today, flash, onOpen, onToggle, onCreate, onSaving }: Props) {
  const { month } = view
  const title = MOMENT_LABEL[side.moment]
  const last = side.moment === 'comissao'
  const { carry } = planFate(view)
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
        <PlanBar side={side} view={view} />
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
        {last && carry > 0 && <Move icon={<ArrowCircleDown size={26} weight="fill" className="text-p-ink-2" aria-hidden />} label="Veio do 5º dia útil" value={carry} />}
        {last && carry < 0 && <Move icon={<ArrowCircleUp size={26} weight="fill" className="text-p-ink-2" aria-hidden />} label={side.income > 0 ? 'Cobre o 5º dia útil' : 'Faltou no 5º dia útil'} value={-carry} />}
        {side.bills.map((l) => (
          <Row key={l.item.id} line={l} month={month} flash={flash.has(l.item.id)} onOpen={onOpen} onToggle={onToggle} />
        ))}
        {side.reserves.map((l) => (
          <Row key={l.item.id} line={l} month={month} onOpen={onOpen} icon={<Wallet size={26} weight="fill" className="text-p-field" aria-hidden />} />
        ))}
      </ul>
      <Fate side={side} view={view} today={today} onSaving={onSaving} />
    </section>
  )
}

// Linha que não é conta nem entrada: dinheiro que passa de um recebimento para o outro, ou que fica
function Move({ icon, label, note, value, strong, as: Tag = 'li' }: { icon: React.ReactNode; label: string; note?: string; value: number; strong?: boolean; as?: 'li' | 'div' }) {
  return (
    <Tag className="flex min-h-14 items-center py-2">
      <span className="-ml-2 flex w-11 shrink-0 items-center justify-center">{icon}</span>
      <span className="min-w-0 flex-1 pl-1 pr-3">
        <span className={cn('block text-base', strong && 'font-medium')}>{label}</span>
        {note && <span className="block text-sm text-p-ink-2">{note}</span>}
      </span>
      <Money value={value} className={cn('shrink-0 text-base', strong && 'font-medium')} />
    </Tag>
  )
}

// O destino do que sobra, no pé do cartão. Só a caixinha é champagne: é o único dinheiro para guardar.
function Fate({ side, view, today, onSaving }: { side: PlanSide; view: PlanMonth; today: string; onSaving: () => void }) {
  const { carry, stay } = planFate(view)
  const last = side.moment === 'comissao'
  const waits = waitsCommission(view)
  const left = last ? stay : side.left
  const saving = savingStatus(view, today)
  const over = view.past || (!last && !waits && view.sides.some((s) => s.moment === 'comissao' && s.income > 0))
  // guardou a mais que o plano: o que ficou na conta já não segue a conta dele
  const beyond = last && view.saved > view.save
  const covers = carry < 0 && view.sides.some((s) => s.moment === 'comissao' && s.income > 0)
  const Glyph = saving.state === 'feito' ? CheckCircle : PiggyBank
  return (
    <div className="border-t border-p-line px-4 pb-2 pt-2 lg:px-6">
      {last && view.save > 0 && (
        <button type="button" onClick={onSaving} aria-haspopup="dialog" className="-mx-2 my-1 flex min-h-16 w-[calc(100%+16px)] items-center rounded-ctl bg-p-side-active py-2 pr-2 text-left text-p-side-active-ink">
          <span className="flex w-11 shrink-0 items-center justify-center">
            <Glyph size={28} weight="fill" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 pl-1 pr-3">
            <span className="block text-lg font-semibold">Guardar na caixinha</span>
            <span className="block text-sm">{saving.text}</span>
          </span>
          <Money value={view.save} className="shrink-0 text-lg font-semibold" />
          <CaretRight size={16} weight="bold" className="ml-1 shrink-0" aria-hidden />
        </button>
      )}
      {left < 0 ? (
        <Move as="div" strong icon={<WarningCircle size={26} weight="fill" className="text-p-warn" aria-hidden />} label={last ? 'Falta no mês' : 'Falta'} note={last || !covers ? undefined : waits ? 'Sai da comissão' : 'Saiu da comissão'} value={-left} />
      ) : beyond ? null : (
        <Move
          as="div"
          icon={<Bank size={26} weight="fill" className="text-p-field" aria-hidden />}
          label={over ? 'Ficou na conta' : !last && waits ? 'Deixe na conta' : 'Fica na conta'}
          note={!last && waits && left > 0 && view.save > 0 ? 'Só guarde depois da comissão' : undefined}
          value={left}
        />
      )}
    </div>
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
  const note = lineNote(line, month)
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
