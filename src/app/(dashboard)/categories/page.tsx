'use client'

import { useState, useEffect } from 'react'
import { getLocalTransactions, isLocalMode } from '@/lib/local-data'
import { createClient } from '@/lib/supabase/client'
import { Tag, Plus, Trash2, Loader2, X } from 'lucide-react'
import PageShell from '@/components/layout/page-shell'

const DEFAULT_CATS = [
  { name: 'Alimentação', type: 'despesa', emoji: '🍽️' },
  { name: 'Moradia',     type: 'despesa', emoji: '🏠' },
  { name: 'Transporte',  type: 'despesa', emoji: '🚗' },
  { name: 'Saúde',       type: 'despesa', emoji: '💊' },
  { name: 'Educação',    type: 'despesa', emoji: '📚' },
  { name: 'Lazer',       type: 'despesa', emoji: '🎮' },
  { name: 'Vestuário',   type: 'despesa', emoji: '👕' },
  { name: 'Assinaturas', type: 'despesa', emoji: '📱' },
  { name: 'Mercado',     type: 'despesa', emoji: '🛒' },
  { name: 'Outros',      type: 'despesa', emoji: '📦' },
  { name: 'Salário',     type: 'receita', emoji: '💰' },
  { name: 'Freelance',   type: 'receita', emoji: '💻' },
  { name: 'Investimentos', type: 'receita', emoji: '📈' },
  { name: 'Aluguel',     type: 'receita', emoji: '🏘️' },
  { name: 'Bônus',       type: 'receita', emoji: '🎁' },
  { name: 'Venda',       type: 'receita', emoji: '🛍️' },
  { name: 'Dividendos',  type: 'receita', emoji: '📊' },
  { name: 'Outros',      type: 'receita', emoji: '✨' },
]

const EMOJI_OPTIONS = [
  '🍽️','🏠','🚗','💊','📚','🎮','👕','📱','🛒','📦',
  '💰','💻','📈','🏘️','🎁','🛍️','📊','✨','🎯','💡',
  '🎵','✈️','🚌','⚽','🎨','🐶','🌱','☕','🎂','💎',
  '🔧','📷','🏋️','🌊','🎪','🎭','🧴','💄','👟','🏆',
]

export default function CategoriesPage() {
  const [transactions, setTransactions] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'despesa' | 'receita'>('despesa')
  const [customCats, setCustomCats] = useState<{ name: string; type: string; emoji: string }[]>([])

  // Modal nova categoria
  const [modalOpen, setModalOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<'despesa' | 'receita'>('despesa')
  const [newEmoji, setNewEmoji] = useState('💸')

  useEffect(() => {
    loadData()
    try {
      const saved = localStorage.getItem('custom_categories')
      if (saved) setCustomCats(JSON.parse(saved))
    } catch {}
  }, [])

  async function loadData() {
    setLoading(true)

    if (isLocalMode) {
      setTransactions(getLocalTransactions())
      setLoading(false)
      return
    }

    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }
    const { data } = await supabase.from('transactions').select('*').eq('user_id', user.id)
    setTransactions(data || [])
    setLoading(false)
  }

  function openModal() {
    setNewType(tab)
    setNewEmoji(tab === 'receita' ? '💵' : '💸')
    setNewName('')
    setModalOpen(true)
  }

  function addCategory() {
    if (!newName.trim()) return
    const cat = { name: newName.trim(), type: newType, emoji: newEmoji }
    const updated = [...customCats, cat]
    setCustomCats(updated)
    localStorage.setItem('custom_categories', JSON.stringify(updated))
    setTab(newType)
    setModalOpen(false)
  }

  function removeCategory(name: string, type: string) {
    const updated = customCats.filter(c => !(c.name === name && c.type === type))
    setCustomCats(updated)
    localStorage.setItem('custom_categories', JSON.stringify(updated))
  }

  const allCats = [...DEFAULT_CATS, ...customCats]
  const filtered = allCats.filter(c => c.type === tab)

  const totals = transactions.reduce((acc: Record<string, number>, t) => {
    acc[t.category] = (acc[t.category] || 0) + Number(t.amount)
    return acc
  }, {})

  const counts = transactions.reduce((acc: Record<string, number>, t) => {
    acc[t.category] = (acc[t.category] || 0) + 1
    return acc
  }, {})

  const filteredTotal = filtered.reduce((s, c) => s + (totals[c.name] || 0), 0)

  const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  const isCustom = (name: string, type: string) =>
    customCats.some(c => c.name === name && c.type === type)

  return (
    <PageShell
      title="Categorias"
      subtitle="Organize suas receitas e despesas por tipo"
      icon={<Tag size={20} className="text-primary" />}
      action={
        <button type="button" onClick={openModal} className="btn-primary">
          <Plus size={16} /> Nova categoria
        </button>
      }
    >
      <div className="space-y-6 pb-24 md:pb-6">

        {/* Barra de controle: tabs + resumo */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Segmented tabs */}
          <div
            className="inline-flex p-1 rounded-full"
            style={{ background: 'var(--p-panel)', border: '1px solid var(--p-line)' }}
          >
            {(['despesa', 'receita'] as const).map(t => {
              const active = tab === t
              return (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className="px-5 py-2 rounded-full text-sm font-semibold transition-all"
                  style={
                    active
                      ? {
                          background: t === 'receita' ? 'var(--p-pos-soft)' : 'var(--p-neg-soft)',
                          color: t === 'receita' ? 'var(--p-pos)' : 'var(--p-neg)',
                        }
                      : { color: 'var(--p-ink2)' }
                  }
                >
                  {t === 'despesa' ? '↓ Despesas' : '↑ Receitas'}
                </button>
              )
            })}
          </div>

          {/* Resumo do total do grupo */}
          {!loading && (
            <div className="text-right">
              <p className="text-xs uppercase tracking-widest" style={{ color: 'var(--p-muted)' }}>
                Total em {tab === 'despesa' ? 'despesas' : 'receitas'}
              </p>
              <p
                className="font-display text-[26px] leading-tight"
                style={{ color: tab === 'receita' ? 'var(--p-pos)' : 'var(--p-neg)' }}
              >
                {fmt(filteredTotal)}
              </p>
            </div>
          )}
        </div>

        {/* Grid de categorias */}
        {loading ? (
          <div className="flex justify-center py-24">
            <Loader2 className="animate-spin" size={28} style={{ color: 'var(--p-accent)' }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="glass-card p-16 text-center">
            <Tag size={32} className="mx-auto mb-3" style={{ color: 'var(--p-muted)' }} />
            <p className="font-medium" style={{ color: 'var(--p-ink2)' }}>Nenhuma categoria neste grupo</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map(cat => {
              const total = totals[cat.name] || 0
              const count = counts[cat.name] || 0
              const custom = isCustom(cat.name, cat.type)
              return (
                <div key={cat.name + cat.type} className="glass-card p-5 flex flex-col gap-4 group relative">
                  {/* Topo: emoji + excluir */}
                  <div className="flex items-start justify-between">
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0"
                      style={{
                        background: cat.type === 'receita' ? 'var(--p-pos-soft)' : 'var(--p-neg-soft)',
                        border: '1px solid var(--p-line)',
                      }}
                    >
                      {cat.emoji}
                    </div>
                    {custom && (
                      <button
                        onClick={() => removeCategory(cat.name, cat.type)}
                        aria-label={`Excluir ${cat.name}`}
                        className="opacity-0 group-hover:opacity-100 p-2 rounded-full transition-all"
                        style={{ color: 'var(--p-muted)' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>

                  {/* Nome + status */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-[15px] font-medium truncate" style={{ color: 'var(--p-ink)' }}>
                        {cat.name}
                      </p>
                      {custom && (
                        <span
                          className="shrink-0 text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full"
                          style={{ background: 'var(--p-accent-soft)', color: 'var(--p-accent)' }}
                        >
                          Custom
                        </span>
                      )}
                    </div>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--p-muted)' }}>
                      {count > 0 ? `${count} ${count === 1 ? 'transação' : 'transações'}` : 'Sem transações'}
                    </p>
                  </div>

                  {/* Total (destaque serifado) */}
                  <div className="mt-auto pt-2">
                    <p className="text-[11px] uppercase tracking-widest mb-1" style={{ color: 'var(--p-muted)' }}>
                      Total
                    </p>
                    <p
                      className="font-display text-[28px] leading-none"
                      style={{ color: total > 0 ? (cat.type === 'receita' ? 'var(--p-pos)' : 'var(--p-neg)') : 'var(--p-ink2)' }}
                    >
                      {total > 0 ? fmt(total) : '—'}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Modal nova categoria */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,.55)' }}
          onClick={() => setModalOpen(false)}
        >
          <div
            className="glass-modal w-full max-w-md p-6 space-y-5 animate-scaleIn"
            onClick={e => e.stopPropagation()}
          >
            {/* Cabeçalho do modal */}
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[22px]" style={{ color: 'var(--p-ink)' }}>
                Nova categoria
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar"
                className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ background: 'var(--p-panel)', border: '1px solid var(--p-line)', color: 'var(--p-ink2)' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Preview + emoji picker */}
            <div>
              <label className="section-title block">Ícone</label>
              <div className="grid grid-cols-8 gap-2">
                {EMOJI_OPTIONS.map(e => {
                  const selected = newEmoji === e
                  return (
                    <button
                      key={e}
                      type="button"
                      onClick={() => setNewEmoji(e)}
                      className="aspect-square rounded-xl flex items-center justify-center text-xl transition-all active:scale-90"
                      style={{
                        background: selected ? 'var(--p-accent-soft)' : 'var(--p-panel)',
                        border: `1px solid ${selected ? 'var(--p-accent)' : 'var(--p-line)'}`,
                      }}
                    >
                      {e}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Nome */}
            <div>
              <label className="section-title block">Nome</label>
              <input
                type="text"
                placeholder="Ex: Academia, Pet, Viagens..."
                value={newName}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addCategory()}
                className="input-base w-full"
                autoComplete="off"
                autoFocus
              />
            </div>

            {/* Tipo */}
            <div>
              <label className="section-title block">Tipo</label>
              <div className="grid grid-cols-2 gap-2">
                {(['despesa', 'receita'] as const).map(t => {
                  const active = newType === t
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setNewType(t)
                        setNewEmoji(t === 'receita' ? '💵' : '💸')
                      }}
                      className="py-2.5 rounded-xl text-sm font-semibold transition-all"
                      style={{
                        background: active ? (t === 'receita' ? 'var(--p-pos-soft)' : 'var(--p-neg-soft)') : 'var(--p-panel)',
                        border: `1px solid ${active ? (t === 'receita' ? 'var(--p-pos)' : 'var(--p-neg)') : 'var(--p-line)'}`,
                        color: active ? (t === 'receita' ? 'var(--p-pos)' : 'var(--p-neg)') : 'var(--p-ink2)',
                      }}
                    >
                      {t === 'despesa' ? '↓ Despesa' : '↑ Receita'}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Ações */}
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary flex-1">
                Cancelar
              </button>
              <button
                type="button"
                onClick={addCategory}
                disabled={!newName.trim()}
                className="btn-primary flex-1"
              >
                <Plus size={16} /> Adicionar
              </button>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  )
}
