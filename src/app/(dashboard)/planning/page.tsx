'use client'

import { useState, useEffect, useRef } from 'react'
import { getLocalTransactions, isLocalMode } from '@/lib/local-data'
import { createClient } from '@/lib/supabase/client'
import { Calendar, Plus, Trash2, Loader2, ChevronDown, Target } from 'lucide-react'
import PageShell from '@/components/layout/page-shell'

interface Budget {
  id: string
  category: string
  limit: number
  month: string
  emoji: string
}

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const CATS = [
  { name: 'Alimentação', emoji: '🍽️' }, { name: 'Moradia', emoji: '🏠' },
  { name: 'Transporte', emoji: '🚗' }, { name: 'Saúde', emoji: '💊' },
  { name: 'Lazer', emoji: '🎮' }, { name: 'Educação', emoji: '📚' },
  { name: 'Vestuário', emoji: '👕' }, { name: 'Assinaturas', emoji: '📱' },
  { name: 'Mercado', emoji: '🛒' }, { name: 'Outros', emoji: '📦' },
]

// Componente de select customizado — sem fundo branco nativo
function CustomSelect({
  value, onChange, options
}: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string; emoji?: string }[]
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = options.find(o => o.value === value)

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-2.5 px-3 py-3 rounded-xl border border-border bg-secondary/40 hover:bg-secondary/70 transition text-sm text-foreground"
      >
        {selected?.emoji && <span className="text-base">{selected.emoji}</span>}
        <span className="flex-1 text-left font-medium">{selected?.label}</span>
        <ChevronDown size={15} className={`text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute top-full left-0 right-0 mt-1.5 z-50 glass-modal rounded-xl border border-border shadow-xl overflow-hidden max-h-56 overflow-y-auto">
          {options.map(o => (
            <button
              key={o.value}
              type="button"
              onClick={() => { onChange(o.value); setOpen(false) }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-left transition-colors ${
                value === o.value
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-foreground hover:bg-secondary/60'
              }`}
            >
              {o.emoji && <span className="text-base">{o.emoji}</span>}
              <span>{o.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function PlanningPage() {
  const [txs, setTxs] = useState<any[]>([])
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [form, setForm] = useState(() => {
    const d = new Date()
    return { category: 'Alimentação', limit: '', month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
  })
  const [showForm, setShowForm] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    load()
    try {
      const saved = localStorage.getItem('finance_budgets')
      if (saved) setBudgets(JSON.parse(saved))
    } catch {}
    setLoading(false)
  }, [])

  async function load() {
    if (isLocalMode) {
      setTxs(getLocalTransactions())
      return
    }

    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data } = await supabase.from('transactions').select('*').eq('user_id', user.id)
    setTxs(data || [])
  }

  function save(b: Budget[]) { setBudgets(b); localStorage.setItem('finance_budgets', JSON.stringify(b)) }

  function addBudget() {
    if (!(parseFloat(form.limit.replace(',', '.')) > 0)) return
    const cat = CATS.find(c => c.name === form.category)
    const b: Budget = {
      id: Date.now().toString(),
      category: form.category,
      limit: parseFloat(form.limit.replace(',', '.')),
      month: form.month,
      emoji: cat?.emoji || '📦',
    }
    save([...budgets.filter(x => !(x.category === b.category && x.month === b.month)), b])
    setShowForm(false)
    setForm(f => ({ ...f, limit: '' }))
  }

  function getSpent(category: string) {
    return txs
      .filter(t => t.type === 'despesa' && t.category === category && t.date.startsWith(form.month))
      .reduce((s, t) => s + Number(t.amount), 0)
  }

  const monthBudgets = budgets.filter(b => b.month === form.month)
  const totalBudget = monthBudgets.reduce((s, b) => s + b.limit, 0)
  const totalSpent = monthBudgets.reduce((s, b) => s + getSpent(b.category), 0)
  const totalOver = totalSpent > totalBudget
  const totalPct = totalBudget > 0 ? Math.min((totalSpent / totalBudget) * 100, 100) : 0
  const totalRemaining = totalBudget - totalSpent
  const monthLabel = (() => {
    try { return new Date(form.month + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) }
    catch { return form.month }
  })()

  if (loading) return (
    <PageShell title="Planejamento" icon={<Calendar size={20} className="text-primary" />}>
      <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>
    </PageShell>
  )

  return (
    <PageShell title="Planejamento" icon={<Calendar size={20} className="text-primary" />}>
      <div className="space-y-5 pb-24 md:pb-6">

        {/* Resumo do orçamento total — destaque full-width */}
        <div className="glass-card p-6 md:p-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            {/* Totais */}
            <div className="min-w-0 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Orçamento total</span>
                <span className="text-[11px] font-medium capitalize" style={{ color: 'var(--p-accent)' }}>· {monthLabel}</span>
              </div>
              {monthBudgets.length > 0 ? (
                <>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className={`font-display text-4xl md:text-5xl leading-none ${totalOver ? 'expense-text' : 'text-foreground'}`}>
                      {fmt(totalSpent)}
                    </span>
                    <span className="font-display text-lg text-muted-foreground">/ {fmt(totalBudget)}</span>
                  </div>
                  <p className="text-sm font-medium">
                    {totalOver ? (
                      <span className="expense-text">Você ultrapassou o limite em {fmt(Math.abs(totalRemaining))}</span>
                    ) : (
                      <span className="text-muted-foreground">
                        Restam <span className="font-display" style={{ color: 'var(--p-pos)' }}>{fmt(totalRemaining)}</span> para gastar este mês
                      </span>
                    )}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground pt-1">Nenhum limite definido para este mês ainda.</p>
              )}
            </div>

            {/* Seletor de mês + barra */}
            <div className="w-full lg:w-[400px] space-y-3 flex-shrink-0">
              <label className="flex items-center gap-2.5 px-4 py-3 rounded-2xl border border-border bg-secondary/40 hover:bg-secondary/60 transition cursor-pointer">
                <Calendar size={15} style={{ color: 'var(--p-accent)' }} className="flex-shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mês</span>
                <input
                  type="month"
                  value={form.month}
                  onChange={e => setForm(f => ({ ...f, month: e.target.value }))}
                  className="ml-auto text-sm font-semibold text-foreground bg-transparent border-none outline-none"
                />
              </label>

              {monthBudgets.length > 0 && (
                <div className="space-y-1.5">
                  <div className="h-3 rounded-full overflow-hidden" style={{ background: totalOver ? 'var(--p-neg-soft)' : 'var(--p-accent-soft)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${totalPct}%`, background: totalOver ? 'var(--p-neg)' : 'var(--p-accent)' }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>{monthBudgets.length} {monthBudgets.length === 1 ? 'categoria' : 'categorias'}</span>
                    <span className="font-display">{Math.round(totalPct)}% utilizado</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Cabeçalho da seção + botão adicionar */}
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-display text-foreground">Orçamentos por categoria</h2>
          <button
            onClick={() => setShowForm(v => !v)}
            className={showForm ? 'btn-secondary' : 'btn-primary'}
          >
            <Plus size={16} className={showForm ? 'rotate-45 transition-transform' : 'transition-transform'} />
            {showForm ? 'Cancelar' : 'Definir orçamento'}
          </button>
        </div>

        {/* Formulário */}
        {showForm && (
          <div className="glass-card p-5 md:p-6 animate-slideUp">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-4">
              <Target size={15} style={{ color: 'var(--p-accent)' }} /> Novo orçamento
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-4 md:items-end">
              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wide mb-1.5">Categoria</label>
                <CustomSelect
                  value={form.category}
                  onChange={v => setForm(f => ({ ...f, category: v }))}
                  options={CATS.map(c => ({ value: c.name, label: c.name, emoji: c.emoji }))}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wide mb-1.5">Limite (R$)</label>
                <div className="flex items-center gap-2 px-3 py-3 rounded-xl border border-border bg-secondary/40 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15 transition">
                  <span className="text-muted-foreground text-sm font-bold">R$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={form.limit}
                    onChange={e => { const v = e.target.value; if (v === '' || /^\d*[,.]?\d{0,2}$/.test(v)) setForm(f => ({ ...f, limit: v })) }}
                    className="flex-1 bg-transparent outline-none text-sm font-display font-semibold text-foreground placeholder:text-muted-foreground"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={addBudget}
                disabled={!(parseFloat(form.limit.replace(',', '.')) > 0)}
                className="btn-primary justify-center disabled:opacity-40 md:w-auto"
              >
                <Plus size={16} /> Salvar
              </button>
            </div>
          </div>
        )}

        {/* Grid de orçamentos */}
        {monthBudgets.length === 0 ? (
          <div className="glass-card p-12 text-center text-muted-foreground">
            <div className="text-4xl mb-3">🗓️</div>
            <p className="font-display text-lg text-foreground">Nenhum orçamento para este mês</p>
            <p className="text-sm mt-1 opacity-70">Defina limites por categoria para acompanhar seus gastos.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {monthBudgets.map(b => {
              const spent = getSpent(b.category)
              const pct = Math.min((spent / b.limit) * 100, 100)
              const over = spent > b.limit
              const remaining = b.limit - spent
              const barColor = over ? 'var(--p-neg)' : pct > 80 ? 'var(--p-accent3)' : 'var(--p-accent)'
              return (
                <div key={b.id} className="glass-card p-5 flex flex-col gap-4">
                  {/* Cabeçalho do card */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-11 h-11 rounded-2xl flex items-center justify-center text-xl flex-shrink-0"
                        style={{ background: over ? 'var(--p-neg-soft)' : 'var(--p-accent-soft)' }}
                      >
                        {b.emoji}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground truncate">{b.category}</p>
                        <p className={`text-xs mt-0.5 ${over ? 'expense-text font-medium' : 'text-muted-foreground'}`}>
                          {over ? 'Acima do limite' : `${Math.round(pct)}% utilizado`}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        if (!confirm('Excluir este orçamento?')) return
                        save(budgets.filter(x => x.id !== b.id))
                      }}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition flex-shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  {/* Valores */}
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className={`font-display text-2xl leading-none ${over ? 'expense-text' : 'text-foreground'}`}>{fmt(spent)}</span>
                    <span className="font-display text-sm text-muted-foreground">de {fmt(b.limit)}</span>
                  </div>

                  {/* Barra de progresso */}
                  <div className="space-y-1.5 mt-auto">
                    <div className="h-2.5 rounded-full overflow-hidden" style={{ background: over ? 'var(--p-neg-soft)' : 'var(--p-accent-soft)' }}>
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, background: barColor }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className={over ? 'expense-text font-medium' : 'text-muted-foreground'}>
                        {over ? `+${fmt(Math.abs(remaining))}` : `Restam ${fmt(Math.max(remaining, 0))}`}
                      </span>
                      <span className="font-display text-muted-foreground">{Math.round(pct)}%</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </PageShell>
  )
}
