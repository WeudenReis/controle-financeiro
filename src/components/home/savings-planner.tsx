'use client'

import { useMemo, useState } from 'react'
import { Target, Sparkles } from 'lucide-react'

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const parseMoney = (s: string) => Number(String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0

// Sugestões rápidas de objetivos comuns
const PRESETS = [
  { label: 'iPhone', value: 7000 },
  { label: 'Notebook', value: 4500 },
  { label: 'Viagem', value: 3000 },
  { label: 'Reserva', value: 10000 },
]

function monthLabel(monthsAhead: number): string {
  const d = new Date()
  d.setMonth(d.getMonth() + monthsAhead)
  return d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

export default function SavingsPlanner({ capacity }: { capacity: number }) {
  const [name, setName] = useState('')
  const [valueStr, setValueStr] = useState('')
  const [monthly, setMonthly] = useState('') // quanto o usuário quer/pode guardar por mês (opcional)

  const target = parseMoney(valueStr)
  // se o usuário não informar quanto guarda por mês, usa a capacidade calculada
  const perMonth = monthly.trim() ? parseMoney(monthly) : capacity

  const plan = useMemo(() => {
    if (target <= 0) return null
    if (perMonth <= 0) {
      return { feasible: false, months: null as number | null, perMonth: 0 }
    }
    const months = Math.ceil(target / perMonth)
    return { feasible: true, months, perMonth }
  }, [target, perMonth])

  const weekly = perMonth > 0 ? perMonth / 4.33 : 0
  const daily = perMonth > 0 ? perMonth / 30 : 0

  return (
    <div className="glass-card p-6 flex flex-col h-full">
      <div className="flex items-center gap-2.5 mb-1">
        <Target size={17} style={{ color: 'var(--p-accent)' }} />
        <h2 className="text-[13px] uppercase tracking-[0.14em]" style={{ color: 'var(--p-ink2)', fontWeight: 500 }}>Planejador de compra</h2>
      </div>
      <p className="text-[13px] mb-4" style={{ color: 'var(--p-muted)' }}>
        Quanto guardar para conquistar um objetivo — com base na sua sobra mensal.
      </p>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {PRESETS.map(p => (
          <button
            key={p.label}
            onClick={() => { setName(p.label); setValueStr(String(p.value)) }}
            className="px-3 py-1.5 rounded-full text-[12.5px]"
            style={{ background: 'var(--p-panel)', border: '1px solid var(--p-line)', color: 'var(--p-ink2)' }}
          >
            {p.label} · {fmt(p.value)}
          </button>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 gap-3 mb-4">
        <div>
          <label className="text-[11px] uppercase tracking-wide block mb-1.5" style={{ color: 'var(--p-muted)' }}>O que você quer</label>
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Ex.: Notebook novo"
            className="input-base"
          />
        </div>
        <div>
          <label className="text-[11px] uppercase tracking-wide block mb-1.5" style={{ color: 'var(--p-muted)' }}>Valor (R$)</label>
          <input
            value={valueStr}
            onChange={e => setValueStr(e.target.value)}
            inputMode="decimal"
            placeholder="Ex.: 4.500"
            className="input-base"
          />
        </div>
      </div>

      <div className="mb-5">
        <label className="text-[11px] uppercase tracking-wide block mb-1.5" style={{ color: 'var(--p-muted)' }}>
          Quanto quero guardar por mês <span style={{ textTransform: 'none' }}>(opcional)</span>
        </label>
        <input
          value={monthly}
          onChange={e => setMonthly(e.target.value)}
          inputMode="decimal"
          placeholder={capacity > 0 ? `Sua sobra média: ${fmt(capacity)}` : 'Ex.: 300'}
          className="input-base"
        />
      </div>

      {/* Resultado */}
      <div className="mt-auto">
        {!plan ? (
          <div className="rounded-2xl p-5 text-center" style={{ background: 'var(--p-panel)', border: '1px solid var(--p-line)' }}>
            <p className="text-[13.5px]" style={{ color: 'var(--p-ink2)' }}>
              Informe o valor do objetivo para ver o plano.
            </p>
          </div>
        ) : !plan.feasible ? (
          <div className="rounded-2xl p-5" style={{ background: 'var(--p-neg-soft)', border: '1px solid var(--p-line)' }}>
            <p className="text-[13.5px]" style={{ color: 'var(--p-ink)' }}>
              Sua sobra mensal está zerada ou negativa. Registre suas receitas e despesas — ou diga quanto pode guardar por mês — para montar o plano.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl p-5" style={{ background: 'linear-gradient(150deg, var(--p-accent-soft), transparent)', border: '1px solid var(--p-line2)' }}>
            <div className="flex items-center gap-2 mb-2">
              <Sparkles size={15} style={{ color: 'var(--p-accent)' }} />
              <span className="text-[12px] uppercase tracking-[0.12em]" style={{ color: 'var(--p-accent)', fontWeight: 600 }}>Seu plano</span>
            </div>
            <p className="text-[16px] leading-relaxed" style={{ color: 'var(--p-ink)' }}>
              Guardando <b className="font-display" style={{ color: 'var(--p-accent)' }}>{fmt(plan.perMonth)}</b> por mês,
              você compra {name.trim() ? <b>{name.trim()}</b> : 'seu objetivo'} em{' '}
              <b className="font-display" style={{ color: 'var(--p-ink)' }}>{plan.months} {plan.months === 1 ? 'mês' : 'meses'}</b>
              {' '}— até <b>{monthLabel(plan.months!)}</b>.
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-1 mt-3 text-[13px]" style={{ color: 'var(--p-ink2)' }}>
              <span>≈ {fmt(weekly)} por semana</span>
              <span>≈ {fmt(daily)} por dia</span>
            </div>
            {!monthly.trim() && capacity > 0 && (
              <p className="text-[12px] mt-3" style={{ color: 'var(--p-muted)' }}>
                Baseado na sua sobra média de {fmt(capacity)}/mês. Ajuste o valor mensal acima para simular outros ritmos.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
