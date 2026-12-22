'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Snapshot } from '@/types/finance'
import { Money } from '@/components/ui/money'
import { capitalize, monthName, weekdayDate } from '@/lib/client/format'
import { monthKey } from '@/lib/domain/dates'
import { formatBRL } from '@/lib/domain/money'
import { cardIds, dayScale, monthDays } from '@/lib/domain/summary'
import type { MonthSummary } from '@/lib/domain/types'
import { cn } from '@/lib/utils'

// os traços sobem uma vez por abertura do app, não a cada volta ao Início
let risen = false

const labelled = (day: number, last: number, today: number) => day === today || ((day === 1 || day % 5 === 0) && day <= last && Math.abs(day - today) > 2)

// A régua do mês: um traço por dia, do tamanho do que saiu; o ponto em cima marca dia em que entrou dinheiro.
// Passar o dedo (ou as setas) mostra o dia; solto, mostra o mês.
export function MonthRuler({ data, today, summary }: { data: Snapshot; today: string; summary: MonthSummary }) {
  const month = monthKey(today)
  const days = useMemo(() => monthDays(data.transactions, month, cardIds(data.accounts)), [data, month])
  const top = useMemo(() => dayScale(days), [days])
  const [picked, setPicked] = useState<number | null>(null)
  const now = Number(today.slice(8))
  const [rise] = useState(() => !risen)
  useEffect(() => {
    risen = true
  }, [])
  const at = picked === null ? null : days[picked - 1]

  // tocar fora solta o dia; tocar na data, que abre os lançamentos dele, não
  const box = useRef<HTMLElement>(null)
  const held = picked !== null
  useEffect(() => {
    if (!held) return
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setPicked(null)
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [held])

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const area = e.currentTarget.getBoundingClientRect()
    const day = Math.ceil(((e.clientX - area.left) / area.width) * days.length)
    setPicked(Math.min(now, Math.max(1, day)))
  }
  const step = (e: React.KeyboardEvent) => {
    const n = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]
    if (e.key === 'Escape') setPicked(null)
    if (!n) return
    e.preventDefault()
    setPicked((p) => Math.min(now, Math.max(1, (p ?? now + (n < 0 ? 1 : 0)) + n)))
  }

  const title = at ? capitalize(weekdayDate(at.date)) : capitalize(monthName(month))
  const came = at ? at.in : summary.received
  const left = at ? at.out : summary.paid

  return (
    <section
      ref={box}
      aria-label={`${capitalize(monthName(month))}, dia a dia`}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(null)}
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setPicked(null)}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-lg font-semibold">
          {at ? (
            <Link href={`/transactions?dia=${at.date}`} className="relative underline decoration-p-field underline-offset-4 after:absolute after:-inset-x-3 after:-inset-y-2.5 hover:decoration-p-ink">
              {title}
            </Link>
          ) : (
            title
          )}
        </h2>
        <dl className="flex flex-wrap gap-x-5 text-base text-p-ink-2">
          <div className="flex items-center gap-2">
            <dt className="flex items-center gap-2">
              <span aria-hidden className="h-2 w-2 rounded-pill bg-p-accent" />
              {at && at.in === 0 ? 'Nada entrou' : 'Entraram'}
            </dt>
            <dd>{(!at || at.in > 0) && <Money value={came} className="font-medium text-p-ink" />}</dd>
          </div>
          <div className="flex items-center gap-2">
            <dt className="flex items-center gap-2">
              <span aria-hidden className="h-3 w-1.5 rounded-[2px] bg-p-regua" />
              {at && at.out === 0 ? 'Nada saiu' : 'Saíram'}
            </dt>
            <dd>{(!at || at.out > 0) && <Money value={left} className="font-medium text-p-ink" />}</dd>
          </div>
        </dl>
      </div>

      <div
        role="slider"
        tabIndex={0}
        aria-label="Dia do mês"
        aria-valuemin={1}
        aria-valuemax={now}
        aria-valuenow={picked ?? now}
        aria-valuetext={at ? `${title}: entraram ${formatBRL(at.in)}, saíram ${formatBRL(at.out)}` : `${title}: entraram ${formatBRL(came)}, saíram ${formatBRL(left)}`}
        onPointerDown={pick}
        onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && pick(e)}
        onKeyDown={step}
        className="mt-3 grid h-[104px] cursor-pointer touch-pan-y select-none rounded-ctl lg:h-[164px]"
        style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
      >
        {days.map((d, i) => {
          const day = i + 1
          const ahead = day > now
          const cut = top > 0 && d.out > top
          const on = picked === null ? day === now : day === picked
          return (
            <div key={d.date} aria-hidden className="flex min-w-0 flex-col items-center">
              <div className={cn('flex w-full flex-1 flex-col items-center justify-end', rise && !ahead && 'p-anim-traco')} style={rise ? { animationDelay: `${i * 14}ms` } : undefined}>
                <span className={cn('mb-1.5 h-2 w-2 rounded-pill', d.in > 0 ? 'bg-p-accent' : 'bg-transparent')} />
                {/* dia cortado pela escala: a ponta solta avisa que ele é maior do que cabe */}
                {cut && <span className={cn('mb-[3px] h-1 w-[62%] max-w-[16px] rounded-t-[3px]', on ? 'bg-p-ink' : 'bg-p-regua')} />}
                <span
                  className={cn('w-[62%] max-w-[16px] transition-colors', ahead ? 'bg-p-line' : on ? 'bg-p-ink' : 'bg-p-regua', !cut && 'rounded-t-[3px]')}
                  style={{ height: ahead || d.out === 0 || top === 0 ? 3 : `max(5px, ${Math.min(1, d.out / top) * (cut ? 72 : 78)}%)` }}
                />
              </div>
              <span className={cn('h-5 whitespace-nowrap pt-1.5 text-xs leading-none tabular-nums', on ? 'font-semibold text-p-ink' : 'text-p-ink-2')}>
                {picked !== null ? (on || (labelled(day, days.length, picked) && day !== now) ? day : '') : labelled(day, days.length, now) ? (day === now ? 'hoje' : day) : ''}
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
