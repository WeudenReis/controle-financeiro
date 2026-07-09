'use client'

import { useState, useRef } from 'react'
import { X, RefreshCw, AlertCircle, TrendingDown, TrendingUp } from 'lucide-react'
import { addLocalTransaction, isLocalMode } from '@/lib/local-data'
import { createClient } from '@/lib/supabase/client'

interface Props {
  onClose: () => void
  onAdd: (transaction: any) => void
}

const DESPESA_CATS = [
  { name: 'Alimentação', emoji: '🍽️' },
  { name: 'Moradia',     emoji: '🏠' },
  { name: 'Transporte',  emoji: '🚗' },
  { name: 'Saúde',       emoji: '💊' },
  { name: 'Educação',    emoji: '📚' },
  { name: 'Lazer',       emoji: '🎮' },
  { name: 'Vestuário',   emoji: '👕' },
  { name: 'Assinaturas', emoji: '📱' },
  { name: 'Mercado',     emoji: '🛒' },
  { name: 'Outros',      emoji: '📦' },
]

const RECEITA_CATS = [
  { name: 'Salário',       emoji: '💰' },
  { name: 'Freelance',     emoji: '💻' },
  { name: 'Investimentos', emoji: '📈' },
  { name: 'Aluguel',       emoji: '🏘️' },
  { name: 'Bônus',         emoji: '🎁' },
  { name: 'Venda',         emoji: '🛍️' },
  { name: 'Dividendos',    emoji: '📊' },
  { name: 'Outros',        emoji: '✨' },
]

export default function TransactionForm({ onClose, onAdd }: Props) {
  const [loading, setLoading]     = useState(false)
  const [error, setError]         = useState('')
  const [type, setType]           = useState<'despesa' | 'receita'>('despesa')
  const [description, setDescription] = useState('')
  const [amountRaw, setAmountRaw] = useState('')
  const [category, setCategory]   = useState('')
  const [status, setStatus]       = useState('pendente')
  const [notes, setNotes]         = useState('')
  const [recurring, setRecurring] = useState(false)
  const [date, setDate]           = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })
  const amountRef = useRef<HTMLInputElement>(null)

  const isDespesa  = type === 'despesa'
  const categories = isDespesa ? DESPESA_CATS : RECEITA_CATS
  const amountNumber = parseFloat(amountRaw.replace(',', '.'))

  function handleTypeChange(t: 'despesa' | 'receita') {
    setType(t)
    setCategory('')
    setError('')
  }

  function handleAmountChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value
    if (raw === '' || /^\d*[,.]?\d{0,2}$/.test(raw)) {
      setAmountRaw(raw)
      setError('')
    }
  }

  async function handleSubmit() {
    if (!description.trim())                return setError('Informe uma descrição.')
    if (!amountRaw || isNaN(amountNumber) || amountNumber <= 0)
                                            return setError('Informe um valor maior que zero.')
    if (!category)                          return setError('Selecione uma categoria.')

    setLoading(true); setError('')
    try {
      if (isLocalMode) {
        const data = addLocalTransaction({
          description: description.trim(),
          amount: amountNumber,
          type,
          category,
          status,
          notes: notes || null,
          is_recurring: recurring,
          date,
          user_id: 'local-user',
        })
        onAdd(data)
        return
      }

      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setError('Sessão expirada.'); setLoading(false); return }

      const { data, error: err } = await supabase
        .from('transactions')
        .insert({
          description: description.trim(),
          amount:      amountNumber,
          type,
          category,
          status,
          notes:       notes || null,
          is_recurring: recurring,
          date,
          user_id: user.id,
        })
        .select()
        .single()

      if (err) { setError(err.message); setLoading(false); return }
      onAdd(data)
    } catch (e: any) {
      setError(e?.message || 'Erro inesperado.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4"
      style={{ background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(8px)' }}
      onClick={onClose}
    >
      <div
        className="glass-modal w-full md:max-w-md rounded-t-3xl md:rounded-2xl shadow-2xl overflow-hidden animate-slideUp max-h-[92vh] md:max-h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Handle mobile */}
        <div className="flex justify-center pt-3 pb-1 md:hidden">
          <div className="w-10 h-1 rounded-full bg-border" />
        </div>

        {/* Header fixo */}
        <div className="flex items-center justify-between px-6 pt-4 pb-3 border-b border-border flex-shrink-0">
          <h2 className="text-lg font-bold text-foreground">Nova Transação</h2>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition text-gray-500"
          >
            <X size={18} />
          </button>
        </div>

        {/* Corpo com scroll */}
        <div className="px-6 pb-8 space-y-5 overflow-y-auto flex-1">
          <div className="pt-4" />

          {/* Tipo */}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => handleTypeChange('despesa')}
              className={`flex items-center justify-center gap-2 py-3.5 rounded-2xl text-sm font-bold transition-all border-2 ${
                isDespesa
                  ? 'bg-red-50 text-red-600 border-red-300 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/40'
                  : 'bg-secondary text-gray-500 border-transparent hover:bg-accent'
              }`}>
              <TrendingDown size={16} /> Despesa
            </button>
            <button type="button" onClick={() => handleTypeChange('receita')}
              className={`flex items-center justify-center gap-2 py-3.5 rounded-2xl text-sm font-bold transition-all border-2 ${
                !isDespesa
                  ? 'bg-emerald-50 text-emerald-600 border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/40'
                  : 'bg-secondary text-gray-500 border-transparent hover:bg-accent'
              }`}>
              <TrendingUp size={16} /> Receita
            </button>
          </div>

          {/* Banner contextual */}
          <div className={`rounded-2xl px-4 py-2.5 text-xs leading-relaxed border ${
            isDespesa
              ? 'bg-red-50 border-red-100 text-red-700 dark:bg-red-500/10 dark:border-red-500/15 dark:text-red-400'
              : 'bg-emerald-50 border-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/15 dark:text-emerald-400'
          }`}>
            {isDespesa
              ? '↓ Saída de dinheiro — algo que você gastou ou vai gastar.'
              : '↑ Entrada de dinheiro — algo que você recebeu ou vai receber.'}
          </div>

          {/* Descrição */}
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wide mb-1.5">
              Descrição *
            </label>
            <input
              type="text"
              placeholder={isDespesa ? 'Ex: Almoço, Netflix, Conta de luz...' : 'Ex: Salário, Freela, Dividendos...'}
              value={description}
              onChange={e => { setDescription(e.target.value); setError('') }}
              className="input-base transition-all"
            />
          </div>

          {/* Valor */}
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wide mb-1.5">
              Valor (R$) *
            </label>
            <div
              className={`flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition-all cursor-text ${
                isDespesa
                  ? 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/25'
                  : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25'
              }`}
              onClick={() => amountRef.current?.focus()}
            >
              <span
                className="text-2xl font-black leading-none flex-shrink-0 select-none"
                style={{ color: isDespesa ? 'var(--p-neg)' : 'var(--p-pos)' }}
              >
                {isDespesa ? '−' : '+'}
              </span>
              <span className="text-base font-bold text-muted-foreground flex-shrink-0 select-none">R$</span>
              <input
                ref={amountRef}
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={amountRaw}
                onChange={handleAmountChange}
                className="flex-1 bg-transparent outline-none text-2xl font-black placeholder:text-gray-300 dark:placeholder:text-gray-600 min-w-0"
                style={{ color: isDespesa ? 'var(--p-neg)' : 'var(--p-pos)' }}
              />
            </div>
          </div>

          {/* Categorias */}
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wide mb-2">
              Categoria *
            </label>
            <div className="grid grid-cols-4 gap-2">
              {categories.map(c => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => { setCategory(c.name); setError('') }}
                  className={`flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl text-[11px] font-semibold transition-all border-2 ${
                    category === c.name
                      ? isDespesa
                        ? 'bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 border-red-300 dark:border-red-500/40 scale-105'
                        : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-300 dark:border-emerald-500/40 scale-105'
                      : 'bg-secondary text-muted-foreground border-transparent hover:bg-accent'
                  }`}
                >
                  <span className="text-lg leading-none">{c.emoji}</span>
                  <span className="leading-tight text-center line-clamp-1">{c.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Status + Data */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wide mb-1.5">Status</label>
              <select
                value={status}
                onChange={e => setStatus(e.target.value)}
                className="input-base transition-all"
              >
                <option value="pendente">⏳ Pendente</option>
                <option value="pago">✅ {isDespesa ? 'Pago' : 'Recebido'}</option>
                <option value="agendado">📅 Agendado</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wide mb-1.5">Data</label>
              <input
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
                className="input-base transition-all"
              />
            </div>
          </div>

          {/* Notas */}
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wide mb-1.5">
              Notas (opcional)
            </label>
            <textarea
              placeholder="Detalhes adicionais..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={2}
              className="input-base transition-all resize-none"
            />
          </div>

          {/* Recorrente */}
          <div
            className="flex items-center justify-between p-4 rounded-2xl bg-secondary cursor-pointer hover:bg-accent transition"
            onClick={() => setRecurring(r => !r)}
          >
            <div className="flex items-center gap-2.5">
              <RefreshCw size={15} className="text-gray-500" />
              <div>
                <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">Transação recorrente</p>
                <p className="text-xs text-gray-500">Repete todo mês</p>
              </div>
            </div>
            <div className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${recurring ? 'bg-primary' : 'bg-border'}`}>
              <div className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${recurring ? 'translate-x-5' : ''}`} />
            </div>
          </div>

          {/* Erro */}
          {error && (
            <div className="flex items-start gap-2.5 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-sm px-4 py-3 rounded-xl">
              <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Botões */}
          <div className="flex gap-3 pt-1 pb-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-3.5 rounded-full btn-secondary font-semibold text-sm"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="flex-1 px-4 py-3.5 rounded-full font-semibold text-sm transition hover:brightness-105 active:brightness-95 disabled:opacity-50"
              style={{
                background: isDespesa ? 'var(--p-neg)' : 'var(--p-accent)',
                color: 'var(--p-accent-ink)',
              }}
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  Salvando...
                </span>
              ) : isDespesa ? '💸 Registrar Despesa' : '💰 Registrar Receita'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
