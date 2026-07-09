'use client'

import { useState, useEffect } from 'react'
import { Target, Plus, Trash2, CheckCircle2, Loader2, X, TrendingUp } from 'lucide-react'
import PageShell from '@/components/layout/page-shell'
import { getLocalTransactions } from '@/lib/local-data'
import { savingsCapacity } from '@/lib/metrics'

// Ritmo de poupança: com a sobra mensal, em quantos meses (e até quando) a meta fica pronta
function pace(remaining: number, capacity: number): { months: number; when: string } | null {
  if (capacity <= 0 || remaining <= 0) return null
  const months = Math.ceil(remaining / capacity)
  const d = new Date()
  d.setMonth(d.getMonth() + months)
  const when = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return { months, when }
}

interface Goal {
  id: string
  name: string
  target: number
  current: number
  deadline: string
  emoji: string
}

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([])
  const [form, setForm] = useState({ name: '', target: '', deadline: '', emoji: '🎯' })
  const [showForm, setShowForm] = useState(false)
  const [loading, setLoading] = useState(true)
  const [capacity, setCapacity] = useState(0)

  useEffect(() => {
    const saved = localStorage.getItem('finance_goals')
    if (saved) setGoals(JSON.parse(saved))
    setCapacity(savingsCapacity(getLocalTransactions()))
    setLoading(false)
  }, [])

  function save(newGoals: Goal[]) {
    setGoals(newGoals)
    localStorage.setItem('finance_goals', JSON.stringify(newGoals))
  }

  function addGoal() {
    if (!form.name.trim() || !form.target) return
    const goal: Goal = {
      id: Date.now().toString(),
      name: form.name.trim(),
      target: parseFloat(form.target),
      current: 0,
      deadline: form.deadline,
      emoji: form.emoji,
    }
    save([...goals, goal])
    setForm({ name: '', target: '', deadline: '', emoji: '🎯' })
    setShowForm(false)
  }

  function addProgress(id: string, amount: number) {
    save(goals.map(g => g.id === id ? { ...g, current: Math.min(g.current + amount, g.target) } : g))
  }

  function removeGoal(id: string) {
    save(goals.filter(g => g.id !== id))
  }

  const EMOJIS = ['🎯','🏠','🚗','✈️','💻','📱','💍','🎓','💰','🌴','🏋️','🎸']
  const completed = goals.filter(g => g.current >= g.target).length

  return (
    <PageShell title="Metas" icon={<Target size={20} style={{ color: 'var(--p-accent)' }} />}>
      <div className="pb-24 md:pb-6 space-y-6">
        {/* Barra de intro / ação */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-2xl" style={{ color: 'var(--p-ink)' }}>Seus objetivos</p>
            <p className="text-sm mt-0.5" style={{ color: 'var(--p-ink2)' }}>
              {goals.length === 0
                ? 'Defina para onde seu dinheiro está indo.'
                : `${goals.length} meta${goals.length > 1 ? 's' : ''} · ${completed} concluída${completed !== 1 ? 's' : ''}`}
            </p>
          </div>
          <button onClick={() => setShowForm(v => !v)} className={showForm ? 'btn-secondary' : 'btn-primary'}>
            {showForm ? <><X size={16} /> Cancelar</> : <><Plus size={16} /> Nova meta</>}
          </button>
        </div>

        {/* Formulário destacado */}
        {showForm && (
          <div className="glass-card p-6 md:p-7 space-y-5 animate-slideDown">
            <h3 className="section-title">Criar nova meta</h3>

            {/* Emojis */}
            <div className="flex flex-wrap gap-2">
              {EMOJIS.map(e => {
                const active = form.emoji === e
                return (
                  <button
                    key={e}
                    onClick={() => setForm(f => ({ ...f, emoji: e }))}
                    className="w-11 h-11 rounded-2xl text-xl transition-all"
                    style={{
                      background: active ? 'var(--p-accent-soft)' : 'var(--p-card2)',
                      boxShadow: active ? '0 0 0 2px var(--p-accent)' : 'none',
                      transform: active ? 'scale(1.08)' : 'none',
                    }}
                  >
                    {e}
                  </button>
                )
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-3">
                <label className="text-xs mb-1.5 block" style={{ color: 'var(--p-ink2)' }}>Nome da meta</label>
                <input
                  type="text"
                  placeholder="ex.: Viagem à Europa"
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  className="input-base"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs mb-1.5 block" style={{ color: 'var(--p-ink2)' }}>Valor alvo (R$)</label>
                <input
                  type="number"
                  placeholder="0,00"
                  min="0"
                  value={form.target}
                  onChange={e => setForm(f => ({ ...f, target: e.target.value }))}
                  className="input-base"
                />
              </div>
              <div>
                <label className="text-xs mb-1.5 block" style={{ color: 'var(--p-ink2)' }}>Prazo</label>
                <input
                  type="date"
                  value={form.deadline}
                  onChange={e => setForm(f => ({ ...f, deadline: e.target.value }))}
                  className="input-base"
                />
              </div>
            </div>

            <button onClick={addGoal} className="btn-primary w-full md:w-auto"><Plus size={16} /> Criar meta</button>
          </div>
        )}

        {/* Grid de metas */}
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="animate-spin" style={{ color: 'var(--p-accent)' }} />
          </div>
        ) : goals.length === 0 ? (
          <div className="glass-card p-16 text-center">
            <div className="text-5xl mb-4">🎯</div>
            <p className="font-display text-xl" style={{ color: 'var(--p-ink)' }}>Nenhuma meta ainda</p>
            <p className="text-sm mt-1.5" style={{ color: 'var(--p-ink2)' }}>Crie sua primeira meta financeira e acompanhe o progresso.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {goals.map(goal => {
              const pct = Math.min(Math.round((goal.current / goal.target) * 100), 100)
              const done = pct >= 100
              const remaining = Math.max(goal.target - goal.current, 0)
              return (
                <div
                  key={goal.id}
                  className="glass-card p-6 flex flex-col gap-5"
                  style={done ? { boxShadow: '0 0 0 1.5px var(--p-accent), var(--p-shadow)' } : undefined}
                >
                  {/* Cabeçalho */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0"
                        style={{ background: 'var(--p-card2)', border: '1px solid var(--p-line)' }}
                      >
                        {goal.emoji}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-display text-lg truncate" style={{ color: 'var(--p-ink)' }}>{goal.name}</p>
                          {done && <CheckCircle2 size={15} style={{ color: 'var(--p-accent)' }} className="shrink-0" />}
                        </div>
                        {goal.deadline && (
                          <p className="text-xs mt-0.5" style={{ color: 'var(--p-muted)' }}>
                            Prazo: {new Date(goal.deadline + 'T12:00:00').toLocaleDateString('pt-BR')}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => removeGoal(goal.id)}
                      className="p-2 rounded-xl transition-all shrink-0"
                      style={{ color: 'var(--p-muted)' }}
                      onMouseEnter={e => { e.currentTarget.style.color = 'var(--p-neg)'; e.currentTarget.style.background = 'var(--p-neg-soft)' }}
                      onMouseLeave={e => { e.currentTarget.style.color = 'var(--p-muted)'; e.currentTarget.style.background = 'transparent' }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  {/* Anel de progresso + valores */}
                  <div className="flex items-center gap-5">
                    <div
                      className="relative shrink-0 rounded-full flex items-center justify-center"
                      style={{ width: 92, height: 92, background: `conic-gradient(var(--p-accent) ${pct * 3.6}deg, var(--p-line2) 0)` }}
                    >
                      <div
                        className="rounded-full flex items-center justify-center font-display text-lg"
                        style={{ width: 72, height: 72, background: 'var(--p-card)', color: done ? 'var(--p-accent)' : 'var(--p-ink)' }}
                      >
                        {pct}%
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-2xl leading-tight" style={{ color: 'var(--p-ink)' }}>{fmt(goal.current)}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--p-ink2)' }}>de {fmt(goal.target)}</p>
                      <p className="text-xs mt-2" style={{ color: done ? 'var(--p-accent)' : 'var(--p-muted)' }}>
                        {done ? 'Meta concluída' : `faltam ${fmt(remaining)}`}
                      </p>
                    </div>
                  </div>

                  {/* Barra de progresso */}
                  <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--p-line2)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${pct}%`, background: 'var(--p-accent)' }}
                    />
                  </div>

                  {/* Ritmo de poupança */}
                  {!done && (() => {
                    const p = pace(remaining, capacity)
                    return p ? (
                      <div className="flex items-center gap-2 text-xs -mt-1" style={{ color: 'var(--p-ink2)' }}>
                        <TrendingUp size={13} style={{ color: 'var(--p-accent)' }} />
                        No seu ritmo (<b style={{ color: 'var(--p-ink)', fontWeight: 600 }}>{fmt(capacity)}</b>/mês), pronta em <b style={{ color: 'var(--p-ink)', fontWeight: 600 }}>{p.when}</b>
                      </div>
                    ) : null
                  })()}

                  {/* Adicionar progresso */}
                  {!done && (
                    <div className="flex gap-2 mt-auto pt-1">
                      {[50, 100, 500].map(v => (
                        <button
                          key={v}
                          onClick={() => addProgress(goal.id, v)}
                          className="flex-1 py-2 text-xs rounded-full font-semibold transition-all"
                          style={{ background: 'var(--p-accent-soft)', color: 'var(--p-accent)' }}
                          onMouseEnter={e => { e.currentTarget.style.background = 'var(--p-accent)'; e.currentTarget.style.color = 'var(--p-accent-ink)' }}
                          onMouseLeave={e => { e.currentTarget.style.background = 'var(--p-accent-soft)'; e.currentTarget.style.color = 'var(--p-accent)' }}
                        >
                          +{fmt(v)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </PageShell>
  )
}
