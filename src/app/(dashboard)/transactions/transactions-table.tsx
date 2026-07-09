'use client'

import { useState, useMemo, useEffect } from 'react'
import { deleteLocalTransaction, getLocalTransactions, isLocalMode } from '@/lib/local-data'
import { createClient } from '@/lib/supabase/client'
import { Trash2, TrendingUp, TrendingDown, Search } from 'lucide-react'

interface Props { initialData: any[] }

const STATUS_DOT: Record<string, string> = {
  pago:     'var(--p-pos)',
  pendente: 'var(--p-accent)',
  agendado: 'var(--p-ink2)',
}

const STATUS_LABEL: Record<string, string> = {
  pago: 'Pago', pendente: 'Pendente', agendado: 'Agendado'
}

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function TransactionsTableClient({ initialData }: Props) {
  const [data, setData] = useState(initialData)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('todos')
  const [filterMonth, setFilterMonth] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)

  useEffect(() => {
    if (!isLocalMode) return
    setData(getLocalTransactions())
  }, [])

  const filtered = useMemo(() => data.filter(t => {
    const q = search.toLowerCase()
    const matchSearch = !q || t.description?.toLowerCase().includes(q) || t.category?.toLowerCase().includes(q)
    const matchType = filterType === 'todos' || t.type === filterType
    const matchMonth = !filterMonth || t.date.startsWith(filterMonth)
    return matchSearch && matchType && matchMonth
  }), [data, search, filterType, filterMonth])

  const totalReceita = filtered.filter(t=>t.type==='receita').reduce((s,t)=>s+Number(t.amount),0)
  const totalDespesa = filtered.filter(t=>t.type==='despesa').reduce((s,t)=>s+Number(t.amount),0)
  const saldo = totalReceita - totalDespesa

  async function handleDelete(id: string) {
    if (!confirm('Excluir esta transação?')) return
    setDeleting(id)

    if (isLocalMode) {
      const next = deleteLocalTransaction(id)
      setData(next)
      setDeleting(null)
      return
    }

    const supabase = createClient()
    await supabase.from('transactions').delete().eq('id', id)
    setData(d => d.filter(x => x.id !== id))
    setDeleting(null)
  }

  const TYPES = [
    { key: 'todos',   label: 'Todos' },
    { key: 'receita', label: '↑ Receitas' },
    { key: 'despesa', label: '↓ Despesas' },
  ]

  return (
    <div className="space-y-6">
      {/* Resumo do período */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card p-5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--p-muted)]">Receitas</p>
          <p className="font-display text-2xl md:text-[2rem] leading-none mt-3 income-text">{fmt(totalReceita)}</p>
        </div>
        <div className="glass-card p-5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--p-muted)]">Despesas</p>
          <p className="font-display text-2xl md:text-[2rem] leading-none mt-3 expense-text">{fmt(totalDespesa)}</p>
        </div>
        <div className="glass-card p-5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--p-muted)]">Saldo do período</p>
          <p className="font-display text-2xl md:text-[2rem] leading-none mt-3" style={{ color: saldo >= 0 ? 'var(--p-pos)' : 'var(--p-neg)' }}>{fmt(saldo)}</p>
        </div>
        <div className="glass-card p-5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--p-muted)]">Registros</p>
          <p className="font-display text-2xl md:text-[2rem] leading-none mt-3 text-[var(--p-ink)]">{filtered.length}</p>
        </div>
      </div>

      {/* Filtros */}
      <div className="glass-card p-4 md:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--p-muted)]" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por descrição ou categoria..."
              className="input-base pl-10 text-sm w-full"
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 p-1 rounded-full bg-[var(--p-panel)] border border-[var(--p-line)]">
              {TYPES.map(t => {
                const active = filterType === t.key
                return (
                  <button
                    key={t.key}
                    onClick={() => setFilterType(t.key)}
                    className="text-xs px-3.5 py-1.5 rounded-full font-semibold transition-all"
                    style={active
                      ? { background: 'var(--p-accent)', color: 'var(--p-accent-ink)' }
                      : { color: 'var(--p-ink2)' }}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>
            <input
              type="month"
              value={filterMonth}
              onChange={e => setFilterMonth(e.target.value)}
              className="input-base text-xs py-2 w-[150px]"
            />
          </div>
        </div>
      </div>

      {/* Lista */}
      <div className="glass-card divide-y divide-[var(--p-line)]">
        {filtered.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-4xl mb-3 opacity-70">📭</div>
            <p className="text-sm font-medium text-[var(--p-ink2)]">Nenhuma transação encontrada</p>
            <p className="text-xs mt-1 text-[var(--p-muted)]">Ajuste os filtros ou adicione um novo lançamento.</p>
          </div>
        ) : filtered.map(t => (
          <div key={t.id} className="flex items-center gap-4 px-5 md:px-6 py-4 hover:bg-[var(--p-card2)] transition-colors group">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: t.type === 'receita' ? 'var(--p-pos-soft)' : 'var(--p-neg-soft)' }}
            >
              {t.type === 'receita'
                ? <TrendingUp size={16} className="income-text" />
                : <TrendingDown size={16} className="expense-text" />}
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[var(--p-ink)] truncate">{t.description}</p>
              <p className="text-xs text-[var(--p-muted)] mt-0.5 md:hidden">
                {t.category} · {new Date(t.date + 'T12:00:00').toLocaleDateString('pt-BR')}
              </p>
            </div>

            {/* Chip categoria — desktop */}
            <span className="hidden md:inline-flex items-center text-xs font-medium px-3 py-1 rounded-full text-[var(--p-ink2)] bg-[var(--p-panel)] border border-[var(--p-line)] max-w-[160px] truncate">
              {t.category}
            </span>

            {/* Data — desktop */}
            <span className="hidden lg:block text-xs text-[var(--p-muted)] w-[92px] text-right tabular-nums">
              {new Date(t.date + 'T12:00:00').toLocaleDateString('pt-BR')}
            </span>

            {/* Status */}
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full text-[var(--p-ink2)] bg-[var(--p-panel)] border border-[var(--p-line)]">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: STATUS_DOT[t.status] || 'var(--p-ink2)' }} />
              {STATUS_LABEL[t.status] || t.status}
            </span>

            {/* Valor */}
            <span
              className={`font-display text-lg md:text-xl text-right min-w-[110px] md:min-w-[140px] ${t.type === 'receita' ? 'income-text' : 'expense-text'}`}
            >
              {t.type === 'receita' ? '+' : '-'}{fmt(Number(t.amount))}
            </span>

            <button
              onClick={() => handleDelete(t.id)}
              disabled={deleting === t.id}
              className="opacity-60 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 p-2 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-neg)] hover:bg-[var(--p-neg-soft)] transition-all flex-shrink-0"
              aria-label="Excluir transação"
            >
              {deleting === t.id
                ? <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin block" />
                : <Trash2 size={15} />}
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
