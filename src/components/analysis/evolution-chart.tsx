'use client'

import { useEffect, useState } from 'react'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { monthName, monthTitle } from '@/lib/client/format'
import { formatBRL } from '@/lib/domain/money'
import type { MonthPoint } from '@/lib/domain/types'
import { abbrevBRL } from './chart-format'

interface Props {
  // do mês mais antigo ao mais novo (12 meses; no celular só os 6 últimos entram)
  points: MonthPoint[]
  selected: string
  onSelect: (month: string) => void
}

const short = (m: string) => monthName(m).slice(0, 3)

// Abaixo de 640px o gráfico mostra 6 meses para as barras terem largura de toque.
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const on = () => setNarrow(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return narrow
}

interface TickProps {
  x?: number
  y?: number
  payload?: { value: string }
  selected: string
  onSelect: (month: string) => void
}

// Nome do mês no eixo; o escolhido vira um sólido da marca. A área toda é clicável.
function MonthTick({ x = 0, y = 0, payload, selected, onSelect }: TickProps) {
  const m = payload?.value ?? ''
  const on = m === selected
  return (
    <g transform={`translate(${x},${y})`} onClick={() => onSelect(m)} style={{ cursor: 'pointer' }}>
      <rect x={-22} y={0} width={44} height={44} fill="transparent" />
      {on && <rect x={-17} y={6} width={34} height={22} rx={11} fill="var(--p-brand)" />}
      <text x={0} y={22} textAnchor="middle" fontSize={12} fontWeight={on ? 600 : 400} fill={on ? 'var(--p-brand-ink)' : 'var(--p-ink-2)'}>
        {short(m)}
      </text>
    </g>
  )
}

interface TipProps {
  active?: boolean
  payload?: Array<{ payload: MonthPoint }>
}

function Tip({ active, payload }: TipProps) {
  const p = payload?.[0]?.payload
  if (!active || !p) return null
  return (
    <div className="min-w-[200px] rounded-ctl border border-p-line bg-p-surface p-3 text-base shadow-float">
      <p className="mb-2 font-semibold">{monthTitle(p.month)}</p>
      <dl className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <dt className="flex items-center gap-2 text-p-ink-2">
            <span className="h-2.5 w-2.5 rounded-sm bg-p-in" aria-hidden />
            Recebido
          </dt>
          <dd className="tabular-nums">{formatBRL(p.income)}</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="flex items-center gap-2 text-p-ink-2">
            <span className="h-2.5 w-2.5 rounded-sm bg-p-out" aria-hidden />
            Gasto
          </dt>
          <dd className="tabular-nums">{formatBRL(p.expenses)}</dd>
        </div>
        <div className="mt-1 flex items-center justify-between gap-4 border-t border-p-line pt-2">
          <dt className="text-p-ink-2">{p.leftover >= 0 ? 'Sobrou' : 'Faltou'}</dt>
          <dd className="font-semibold tabular-nums">{formatBRL(Math.abs(p.leftover))}</dd>
        </div>
      </dl>
    </div>
  )
}

export function EvolutionChart({ points, selected, onSelect }: Props) {
  const narrow = useNarrow()
  const data = narrow ? points.slice(-6) : points
  // se o mês escolhido ficou fora dos 6 do celular, o recorte termina nele
  const idx = points.findIndex((p) => p.month === selected)
  const shown = narrow && idx >= 0 && idx < points.length - 6 ? points.slice(Math.max(0, idx - 5), idx + 1) : data
  const sel = points.find((p) => p.month === selected)
  const first = shown[0]
  const last = shown[shown.length - 1]
  const label = `Gráfico de barras com o recebido e o gasto de ${monthTitle(first.month)} a ${monthTitle(last.month)}.${
    sel ? ` Em ${monthTitle(sel.month)}, recebido ${formatBRL(sel.income)} e gasto ${formatBRL(sel.expenses)}.` : ''
  } Os valores de cada mês estão na tabela a seguir.`

  return (
    <div className="relative overflow-hidden">
      <ul className="mb-3 flex gap-5 text-sm text-p-ink-2" aria-hidden>
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm bg-p-in" />
          Recebido
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm bg-p-out" />
          Gasto
        </li>
      </ul>
      <div role="img" aria-label={label} className="h-[240px] w-full lg:h-[280px]">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
          <BarChart
            data={shown}
            margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
            barCategoryGap="18%"
            barGap={2}
            onClick={(s) => {
              const m = s?.activeLabel
              if (typeof m === 'string' && m) onSelect(m)
            }}
          >
            <XAxis dataKey="month" tickLine={false} axisLine={{ stroke: 'var(--p-line)' }} interval={0} height={36} tick={<MonthTick selected={selected} onSelect={onSelect} />} />
            <YAxis
              width={44}
              tickLine={false}
              axisLine={false}
              tickCount={4}
              tickFormatter={abbrevBRL}
              tick={{ fontSize: 12, fill: 'var(--p-ink-2)' }}
            />
            <Tooltip content={<Tip />} cursor={{ fill: 'var(--p-surface-2)' }} isAnimationActive={false} />
            <Bar dataKey="income" name="Recebido" fill="var(--p-in)" radius={[4, 4, 0, 0]} isAnimationActive={false} style={{ cursor: 'pointer' }} />
            <Bar dataKey="expenses" name="Gasto" fill="var(--p-out)" radius={[4, 4, 0, 0]} isAnimationActive={false} style={{ cursor: 'pointer' }} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Recebido, gasto e sobra por mês</caption>
        <thead>
          <tr>
            <th scope="col">Mês</th>
            <th scope="col">Recebido</th>
            <th scope="col">Gasto</th>
            <th scope="col">Sobra</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((p) => (
            <tr key={p.month}>
              <th scope="row">{monthTitle(p.month)}</th>
              <td>{formatBRL(p.income)}</td>
              <td>{formatBRL(p.expenses)}</td>
              <td>{p.leftover < 0 ? '−' : ''}{formatBRL(Math.abs(p.leftover))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
