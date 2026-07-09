'use client'

import { useState, useEffect } from 'react'
import { getLocalTransactions, isLocalMode } from '@/lib/local-data'
import { createClient } from '@/lib/supabase/client'
import { BarChart2, TrendingUp, TrendingDown, DollarSign, Receipt, Loader2 } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, LineChart, Line, CartesianGrid } from 'recharts'
import PageShell from '@/components/layout/page-shell'

const tooltipStyle = { background: 'var(--p-card)', border: '1px solid var(--p-line2)', color: 'var(--p-ink)', borderRadius: 12, fontSize: 12 }
const tooltipLabelStyle = { color: 'var(--p-ink2)' }
const axisTick = { fontSize: 11, fill: 'var(--p-muted)' }

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const MONTHS = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']

export default function ReportsPage() {
  const [txs, setTxs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { load() }, [])

  async function load() {
    if (isLocalMode) {
      setTxs(getLocalTransactions())
      setLoading(false)
      return
    }

    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }
    const { data } = await supabase.from('transactions').select('*').eq('user_id', user.id).order('date', { ascending: true })
    setTxs(data || [])
    setLoading(false)
  }

  // Agrupa por mês
  const monthly = txs.reduce((acc: Record<string, { receita: number; despesa: number; saldo: number }>, t) => {
    const d = new Date(t.date + 'T12:00:00')
    const key = `${MONTHS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`
    if (!acc[key]) acc[key] = { receita: 0, despesa: 0, saldo: 0 }
    if (t.type === 'receita') acc[key].receita += Number(t.amount)
    else acc[key].despesa += Number(t.amount)
    acc[key].saldo = acc[key].receita - acc[key].despesa
    return acc
  }, {})

  const monthlyData = Object.entries(monthly).slice(-6).map(([name, v]) => ({ name, ...v }))

  // Totais gerais
  const totalReceita = txs.filter(t => t.type === 'receita').reduce((s, t) => s + Number(t.amount), 0)
  const totalDespesa = txs.filter(t => t.type === 'despesa').reduce((s, t) => s + Number(t.amount), 0)
  const saldo = totalReceita - totalDespesa

  // Top categorias de despesa
  const topCats = Object.entries(
    txs.filter(t => t.type === 'despesa').reduce((acc: Record<string, number>, t) => {
      acc[t.category] = (acc[t.category] || 0) + Number(t.amount); return acc
    }, {})
  ).sort((a, b) => b[1] - a[1]).slice(0, 5)

  const maxCat = topCats[0]?.[1] || 1

  if (loading) return (
    <PageShell title="Relatórios" icon={<BarChart2 size={20} style={{ color: 'var(--p-accent)' }} />}>
      <div className="flex justify-center py-24"><Loader2 className="animate-spin" size={30} style={{ color: 'var(--p-accent)' }} /></div>
    </PageShell>
  )

  const summary = [
    { label: 'Receitas', value: fmt(totalReceita), icon: TrendingUp,   color: 'income-text',                          bgVar: 'var(--p-pos-soft)' },
    { label: 'Despesas', value: fmt(totalDespesa), icon: TrendingDown, color: 'expense-text',                         bgVar: 'var(--p-neg-soft)' },
    { label: 'Saldo',    value: fmt(saldo),        icon: DollarSign,   color: saldo >= 0 ? 'income-text' : 'expense-text', bgVar: saldo >= 0 ? 'var(--p-pos-soft)' : 'var(--p-neg-soft)' },
    { label: 'Transações', value: String(txs.length), icon: Receipt,   color: '',                                     bgVar: 'var(--p-card2)', accent: true },
  ]

  return (
    <PageShell title="Relatórios" icon={<BarChart2 size={20} style={{ color: 'var(--p-accent)' }} />}>
      <div className="space-y-5 pb-24 md:pb-6">
        {/* Cards resumo */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {summary.map(c => (
            <div key={c.label} className="glass-card p-5 flex flex-col gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: c.bgVar }}>
                <c.icon size={18} className={c.color} style={c.accent ? { color: 'var(--p-accent)' } : undefined} />
              </div>
              <p className="text-xs font-medium uppercase tracking-wide" style={{ color: 'var(--p-muted)' }}>{c.label}</p>
              <p className={`font-display text-xl lg:text-2xl leading-tight ${c.color}`} style={c.accent ? { color: 'var(--p-ink)' } : undefined}>{c.value}</p>
            </div>
          ))}
        </div>

        {/* Gráficos lado a lado */}
        {monthlyData.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Receitas vs Despesas */}
            <div className="glass-card p-6">
              <h3 className="font-display text-base mb-5" style={{ color: 'var(--p-ink)' }}>Receitas vs Despesas (6 meses)</h3>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={monthlyData} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--p-line)" vertical={false} />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} width={54} tickFormatter={v => `R$${(v/1000).toFixed(0)}k`} />
                  <Tooltip
                    cursor={{ fill: 'var(--p-line)' }}
                    contentStyle={tooltipStyle}
                    labelStyle={tooltipLabelStyle}
                    formatter={(v: any) => [fmt(v)]}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, color: 'var(--p-ink2)' }} iconType="circle" />
                  <Bar dataKey="receita" fill="var(--p-pos)" radius={[6,6,0,0]} name="Receita" maxBarSize={28} />
                  <Bar dataKey="despesa" fill="var(--p-neg)" radius={[6,6,0,0]} name="Despesa" maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Evolução do saldo */}
            <div className="glass-card p-6">
              <h3 className="font-display text-base mb-5" style={{ color: 'var(--p-ink)' }}>Evolução do saldo</h3>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={monthlyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--p-line)" vertical={false} />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} width={54} tickFormatter={v => `R$${(v/1000).toFixed(0)}k`} />
                  <Tooltip contentStyle={tooltipStyle} labelStyle={tooltipLabelStyle} formatter={(v: any) => [fmt(v)]} />
                  <Line type="monotone" dataKey="saldo" stroke="var(--p-accent)" strokeWidth={2.5} dot={{ fill: 'var(--p-accent)', r: 4 }} activeDot={{ r: 6 }} name="Saldo" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Top categorias */}
        {topCats.length > 0 && (
          <div className="glass-card p-6 space-y-4">
            <h3 className="font-display text-base" style={{ color: 'var(--p-ink)' }}>Top categorias de despesa</h3>
            <div className="space-y-4">
              {topCats.map(([cat, val]) => (
                <div key={cat}>
                  <div className="flex justify-between text-sm mb-1.5">
                    <span className="font-medium" style={{ color: 'var(--p-ink)' }}>{cat}</span>
                    <span className="expense-text font-display">{fmt(val)}</span>
                  </div>
                  <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--p-neg-soft)' }}>
                    <div className="h-full rounded-full transition-all" style={{ background: 'var(--p-neg)', width: `${(val/maxCat)*100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {txs.length === 0 && (
          <div className="glass-card p-16 text-center" style={{ color: 'var(--p-ink2)' }}>
            <BarChart2 size={36} className="mx-auto mb-4 opacity-30" />
            <p className="font-display text-lg" style={{ color: 'var(--p-ink)' }}>Nenhuma transação ainda</p>
            <p className="text-sm mt-1.5" style={{ color: 'var(--p-muted)' }}>Adicione transações para ver seus relatórios</p>
          </div>
        )}
      </div>
    </PageShell>
  )
}
