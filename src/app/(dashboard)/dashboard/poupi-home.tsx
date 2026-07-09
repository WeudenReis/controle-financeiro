'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import TransactionForm from './transaction-form'
import { getLocalProfile, getLocalTransactions, getRealBalance, getLocalBanks } from '@/lib/local-data'
import { computeMetrics } from '@/lib/metrics'
import BankCards from '@/components/home/bank-cards'
import SavingsPlanner from '@/components/home/savings-planner'
import { Plus, ArrowUpRight, ArrowDownRight, ChevronRight, TrendingUp, TrendingDown, PiggyBank, CalendarDays } from 'lucide-react'

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

function splitMoney(v: number) {
  const s = fmt(v)
  const m = s.match(/^(.*)(,\d{2})$/)
  return m ? { main: m[1], cents: m[2] } : { main: s, cents: '' }
}

const DONUT_COLORS = ['var(--p-accent)', 'var(--p-accent2)', 'var(--p-pos)', 'var(--p-muted)']

// Tile de métrica
function Metric({ label, value, sub, tone }: { label: string; value: string; sub?: React.ReactNode; tone?: 'pos' | 'neg' }) {
  return (
    <div className="glass-card p-5">
      <p className="text-[11px] uppercase tracking-[0.12em]" style={{ color: 'var(--p-muted)', fontWeight: 500 }}>{label}</p>
      <p className="font-display text-[26px] md:text-[30px] leading-tight mt-1" style={{ color: tone === 'pos' ? 'var(--p-pos)' : tone === 'neg' ? 'var(--p-neg)' : 'var(--p-ink)' }}>
        {value}
      </p>
      {sub && <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--p-ink2)' }}>{sub}</p>}
    </div>
  )
}

export default function PoupiHome() {
  const [txs, setTxs] = useState<any[]>([])
  const [profile, setProfile] = useState<any>(null)
  const [goal, setGoal] = useState<any>(null)
  const [banks, setBanks] = useState<any[]>([])
  const [showForm, setShowForm] = useState(false)
  const [realBalance, setRealBalance] = useState<{ bank: number; credit: number; hasData: boolean }>({ bank: 0, credit: 0, hasData: false })
  const searchParams = useSearchParams()
  const router = useRouter()

  useEffect(() => {
    const load = () => {
      setTxs(getLocalTransactions())
      setRealBalance(getRealBalance())
      setBanks(getLocalBanks())
    }
    load()
    setProfile(getLocalProfile())
    try {
      const g = JSON.parse(localStorage.getItem('finance_goals') || '[]')
      if (Array.isArray(g) && g.length) setGoal(g[0])
    } catch {}

    window.addEventListener('poupi:tx-changed', load)
    window.addEventListener('poupi:banks-changed', load)
    return () => {
      window.removeEventListener('poupi:tx-changed', load)
      window.removeEventListener('poupi:banks-changed', load)
    }
  }, [])

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setShowForm(true)
      router.replace('/dashboard')
    }
  }, [searchParams, router])

  // ── Dados do mês ──
  const now = new Date()
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const monthName = now.toLocaleDateString('pt-BR', { month: 'long' })
  const dateLabel = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

  const metrics = useMemo(() => computeMetrics(txs), [txs])

  const { entrou, saiu, saldo, donutSegments, donutGradient } = useMemo(() => {
    const monthTx = txs.filter(t => String(t.date).startsWith(monthKey))
    const entrou = monthTx.filter(t => t.type === 'receita').reduce((s, t) => s + Number(t.amount || 0), 0)
    const saiu = monthTx.filter(t => t.type === 'despesa').reduce((s, t) => s + Number(t.amount || 0), 0)

    const byCat = new Map<string, number>()
    for (const t of monthTx) {
      if (t.type !== 'despesa') continue
      const cat = t.category || 'Outros'
      byCat.set(cat, (byCat.get(cat) || 0) + Number(t.amount || 0))
    }
    const sorted = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1])
    const top = sorted.slice(0, 3)
    const restSum = sorted.slice(3).reduce((s, [, v]) => s + v, 0)
    const segments = [
      ...top.map(([name, value]) => ({ name, value })),
      ...(restSum > 0 ? [{ name: 'Demais', value: restSum }] : []),
    ].map((seg, i) => ({ ...seg, pct: saiu > 0 ? Math.round((seg.value / saiu) * 100) : 0, color: DONUT_COLORS[i] || DONUT_COLORS[3] }))

    let acc = 0
    const stops = segments.map(seg => {
      const from = acc
      acc += saiu > 0 ? (seg.value / saiu) * 100 : 0
      return `${seg.color} ${from}% ${Math.min(acc, 100)}%`
    })
    const gradient = stops.length ? `conic-gradient(${stops.join(', ')})` : `conic-gradient(var(--p-card2) 0 100%)`

    return { entrou, saiu, saldo: entrou - saiu, donutSegments: segments, donutGradient: gradient }
  }, [txs, monthKey])

  const recent = useMemo(
    () => [...txs].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, 6),
    [txs]
  )

  const rawName = profile?.full_name?.trim() || ''
  const nome = rawName && rawName !== 'Modo Local' ? rawName.split(' ')[0] : ''
  const goalPct = goal?.target > 0 ? Math.min(100, Math.round((Number(goal.current) / Number(goal.target)) * 100)) : 0
  const goalFalta = goal ? Math.max(0, Number(goal.target) - Number(goal.current)) : 0

  const heroValue = realBalance.hasData ? realBalance.bank : saldo
  const money = splitMoney(heroValue)
  const banksCount = banks.filter(b => typeof b.balance === 'number').length

  function handleAdd(t: any) {
    setTxs(prev => [t, ...prev])
    setShowForm(false)
  }

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 md:px-8 pt-7 pb-6 space-y-5">

      {/* ── Saudação ── */}
      <div className="space-y-1">
        <p suppressHydrationWarning className="text-[11px] uppercase tracking-[0.18em]" style={{ color: 'var(--p-muted)', fontWeight: 500 }}>{dateLabel}</p>
        <h1 className="font-display text-[30px] md:text-[40px] leading-[1.05]" style={{ color: 'var(--p-ink)' }}>
          {nome ? `Bom te ver, ${nome}.` : 'Bom te ver.'}
        </h1>
      </div>

      {/* ── Hero: saldo (2 col) + cartões (1 col) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div
          className="grain relative p-7 md:p-9 overflow-hidden flex flex-col lg:col-span-2"
          style={{ borderRadius: 24, background: 'linear-gradient(158deg, var(--card-a, #25382E), var(--card-b, #141F19))', border: '1px solid var(--p-line)', boxShadow: 'var(--p-shadow)' }}
        >
          <p suppressHydrationWarning className="text-[12px] uppercase tracking-[0.14em]" style={{ color: 'var(--p-ink2)', fontWeight: 500 }}>
            {realBalance.hasData ? 'Patrimônio' : `Saldo · ${monthName}`}
            {realBalance.hasData && banksCount > 0 && (
              <span style={{ color: 'var(--p-muted)' }}> · {banksCount} {banksCount === 1 ? 'conta' : 'contas'} conectadas</span>
            )}
          </p>
          <p className="font-display leading-none mt-2" style={{ color: 'var(--p-ink)', fontSize: 'clamp(44px, 6vw, 66px)' }}>
            {money.main}{money.cents && <span style={{ fontSize: '0.58em', color: 'var(--p-ink2)' }}>{money.cents}</span>}
          </p>

          <div className="flex flex-wrap items-center gap-4 mt-5 text-[13.5px]" style={{ color: 'var(--p-ink2)' }}>
            <span className="flex items-center gap-1.5"><ArrowUpRight size={15} style={{ color: 'var(--p-pos)' }} /> Entrou <b style={{ color: 'var(--p-ink)', fontWeight: 600 }}>{fmt(entrou)}</b></span>
            <span style={{ width: 1, height: 14, background: 'var(--p-line2)' }} />
            <span className="flex items-center gap-1.5"><ArrowDownRight size={15} style={{ color: 'var(--p-neg)' }} /> Saiu <b style={{ color: 'var(--p-ink)', fontWeight: 600 }}>{fmt(saiu)}</b></span>
            <span style={{ width: 1, height: 14, background: 'var(--p-line2)' }} />
            <span className="flex items-center gap-1.5"><PiggyBank size={15} style={{ color: 'var(--p-accent)' }} /> Guardado <b style={{ color: 'var(--p-ink)', fontWeight: 600 }}>{fmt(Math.max(0, saldo))}</b></span>
          </div>

          <p className="text-[14.5px] mt-5 leading-relaxed max-w-xl" style={{ color: 'var(--p-ink2)' }}>
            {saldo >= 0
              ? <>Você fechou <span style={{ color: 'var(--p-ink)' }}>{fmt(Math.abs(saldo))}</span> positivos este mês. Continue assim.</>
              : <>O mês fechou <span style={{ color: 'var(--p-ink)' }}>{fmt(Math.abs(saldo))}</span> negativos — vamos ajustar juntos.</>}
          </p>

          <div className="flex flex-wrap gap-3 mt-auto pt-7">
            <button onClick={() => setShowForm(true)} className="btn-primary px-6 py-3.5 text-[14.5px]"><Plus size={17} /> Novo lançamento</button>
            <Link href="/export" className="btn-secondary px-6 py-3.5 text-[14.5px]">Exportar</Link>
          </div>
        </div>

        <BankCards banks={banks} />
      </div>

      {/* ── Métricas ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Metric
          label="Taxa de economia"
          value={metrics.savingsRate != null ? `${metrics.savingsRate}%` : '—'}
          sub="da sua renda este mês"
          tone={metrics.savingsRate != null && metrics.savingsRate < 0 ? 'neg' : 'pos'}
        />
        <Metric
          label="Sobra do mês"
          value={fmt(saldo)}
          sub={monthName}
          tone={saldo >= 0 ? 'pos' : 'neg'}
        />
        <Metric
          label="Gasto médio / dia"
          value={fmt(metrics.dailyAvg)}
          sub={<span className="flex items-center gap-1"><CalendarDays size={12} /> neste mês</span>}
        />
        <Metric
          label="Despesas vs mês passado"
          value={metrics.expenseDeltaPct != null ? `${metrics.expenseDeltaPct > 0 ? '+' : ''}${metrics.expenseDeltaPct}%` : '—'}
          sub={
            metrics.expenseDeltaPct == null ? 'sem base anterior'
            : <span className="flex items-center gap-1">
                {metrics.expenseDeltaPct > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                {metrics.expenseDeltaPct > 0 ? 'gastou mais' : 'gastou menos'}
              </span>
          }
          tone={metrics.expenseDeltaPct != null && metrics.expenseDeltaPct > 0 ? 'neg' : 'pos'}
        />
      </div>

      {/* ── Planejador de compra + Para onde foi ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        <SavingsPlanner capacity={metrics.capacity} />

        <div className="glass-card p-6 flex flex-col">
          <div className="flex items-baseline justify-between mb-5">
            <h2 className="text-[13px] uppercase tracking-[0.14em]" style={{ color: 'var(--p-ink2)', fontWeight: 500 }}>Para onde foi</h2>
            <span className="text-[15px] font-display" style={{ color: 'var(--p-ink)' }}>{fmt(saiu)}</span>
          </div>
          {saiu > 0 ? (
            <div className="flex items-center gap-6 my-auto">
              <div className="relative shrink-0 rounded-full flex items-center justify-center" style={{ width: 148, height: 148, background: donutGradient }}>
                <div className="rounded-full flex flex-col items-center justify-center" style={{ width: 98, height: 98, background: 'var(--p-card)' }}>
                  {metrics.topCategory && (
                    <>
                      <span className="text-[10px] uppercase" style={{ color: 'var(--p-muted)' }}>Maior</span>
                      <span className="text-[12px] font-display text-center px-1 leading-tight" style={{ color: 'var(--p-ink)' }}>{metrics.topCategory.name}</span>
                    </>
                  )}
                </div>
              </div>
              <div className="space-y-3 min-w-0 flex-1">
                {donutSegments.map((seg, i) => (
                  <div key={`${seg.name}-${i}`} className="flex items-center gap-2.5 text-[13.5px]">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: seg.color }} />
                    <span className="truncate" style={{ color: 'var(--p-ink2)' }}>{seg.name}</span>
                    <span className="ml-auto font-display" style={{ color: 'var(--p-ink)' }}>{seg.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center my-auto">
              <PiggyBank size={28} className="mx-auto mb-2" style={{ color: 'var(--p-muted)' }} />
              <p className="text-[14px]" style={{ color: 'var(--p-ink2)' }}>Nenhum gasto este mês</p>
              <p className="text-[12.5px] mt-1" style={{ color: 'var(--p-muted)' }}>Registre um lançamento para ver o gráfico.</p>
            </div>
          )}
        </div>
      </div>

      {/* ── Meta + Movimentações ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Meta */}
        {goal ? (
          <Link href="/goals" className="glass-card p-6 flex items-center gap-5 block">
            <div className="relative shrink-0 rounded-full flex items-center justify-center" style={{ width: 68, height: 68, background: `conic-gradient(var(--p-accent) ${goalPct * 3.6}deg, var(--p-line2) 0)` }}>
              <div className="rounded-full flex items-center justify-center text-[13px] font-display" style={{ width: 52, height: 52, background: 'var(--p-card)', color: 'var(--p-ink)' }}>{goalPct}%</div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-[0.12em]" style={{ color: 'var(--p-muted)', fontWeight: 500 }}>Meta em andamento</p>
              <p className="text-[18px] font-display truncate" style={{ color: 'var(--p-ink)' }}>{goal.name || goal.title || 'Minha meta'}</p>
              <p className="text-[13px]" style={{ color: 'var(--p-ink2)' }}>faltam {fmt(goalFalta)}</p>
            </div>
            <ChevronRight size={18} style={{ color: 'var(--p-muted)' }} />
          </Link>
        ) : (
          <Link href="/goals" className="glass-card p-6 flex items-center justify-between block">
            <div>
              <p className="text-[17px] font-display" style={{ color: 'var(--p-ink)' }}>Defina sua primeira meta</p>
              <p className="text-[13px]" style={{ color: 'var(--p-ink2)' }}>Uma viagem, uma reserva, um sonho.</p>
            </div>
            <ChevronRight size={18} style={{ color: 'var(--p-muted)' }} />
          </Link>
        )}

        {/* Movimentações */}
        <div className="glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[13px] uppercase tracking-[0.14em]" style={{ color: 'var(--p-ink2)', fontWeight: 500 }}>Movimentações</h2>
            <Link href="/transactions" className="text-[12px] flex items-center gap-0.5" style={{ color: 'var(--p-accent)' }}>Ver tudo <ChevronRight size={13} /></Link>
          </div>
          {recent.length > 0 ? (
            <div>
              {recent.map((t, i) => (
                <div key={t.id || i} className="flex items-center gap-3.5 py-3" style={{ borderTop: i > 0 ? '1px solid var(--p-line)' : 'none' }}>
                  <div className="w-9 h-9 rounded-full flex items-center justify-center text-[13px] font-display shrink-0" style={{ background: t.type === 'receita' ? 'var(--p-pos-soft)' : 'var(--p-panel)', color: t.type === 'receita' ? 'var(--p-pos)' : 'var(--p-ink2)', border: '1px solid var(--p-line)' }}>
                    {(t.category || '?')[0].toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] truncate" style={{ color: 'var(--p-ink)', fontWeight: 500 }}>{t.description}</p>
                    <p className="text-[11.5px]" style={{ color: 'var(--p-muted)' }}>{t.category || 'Sem categoria'} · {new Date(String(t.date).slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</p>
                  </div>
                  <p className="text-[14px] font-display shrink-0" style={{ color: t.type === 'receita' ? 'var(--p-pos)' : 'var(--p-ink)' }}>{t.type === 'receita' ? '+' : '−'} {fmt(Number(t.amount || 0))}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-10 text-center">
              <p className="text-[14px]" style={{ color: 'var(--p-ink2)' }}>Nada por aqui ainda</p>
              <button onClick={() => setShowForm(true)} className="text-[13px] mt-1" style={{ color: 'var(--p-accent)' }}>Registrar meu primeiro lançamento →</button>
            </div>
          )}
        </div>
      </div>

      {showForm && <TransactionForm onClose={() => setShowForm(false)} onAdd={handleAdd} />}
    </div>
  )
}
