'use client'

import { useState, useEffect } from 'react'
import { getLocalProfile, getLocalTransactions, isLocalMode } from '@/lib/local-data'
import { createClient } from '@/lib/supabase/client'
import { Download, FileText, FileSpreadsheet, Loader2, CheckCircle2, Calendar, ListChecks } from 'lucide-react'
import PageShell from '@/components/layout/page-shell'
import { generatePDF } from '@/lib/pdf'

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const csvEsc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`

export default function ExportPage() {
  const [txs, setTxs] = useState<any[]>([])
  const [profile, setProfile] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [filterMonth, setFilterMonth] = useState('')

  useEffect(() => { load() }, [])

  async function load() {
    if (isLocalMode) {
      setTxs(getLocalTransactions())
      setProfile(getLocalProfile())
      setLoading(false)
      return
    }

    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }
    const [{ data: t }, { data: p }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', user.id).order('date', { ascending: false }),
      supabase.from('profiles').select('*').eq('id', user.id).single(),
    ])
    setTxs(t || [])
    setProfile(p)
    setLoading(false)
  }

  const filtered = filterMonth ? txs.filter(t => t.date.startsWith(filterMonth)) : txs

  async function exportPDF() {
    setExporting('pdf')
    try {
      await generatePDF(filtered, profile)
      setDone('pdf')
      setTimeout(() => setDone(null), 3000)
    } catch (err) {
      console.error('Falha ao gerar PDF', err)
      alert('Falha ao gerar o PDF. Tente novamente.')
    } finally {
      setExporting(null)
    }
  }

  function exportCSV() {
    setExporting('csv')
    const header = ['Data','Descrição','Categoria','Tipo','Status','Valor','Notas']
    const rows = filtered.map(t => [
      new Date(t.date+'T12:00:00').toLocaleDateString('pt-BR'),
      csvEsc(t.description),
      csvEsc(t.category),
      t.type,
      t.status,
      Number(t.amount).toFixed(2),
      csvEsc(t.notes),
    ])
    const csv = [header, ...rows].map(r => r.join(',')).join('\n')
    const blob = new Blob(['﻿'+csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `financas_${filterMonth||'completo'}.csv`; a.click()
    URL.revokeObjectURL(url)
    setExporting(null); setDone('csv')
    setTimeout(() => setDone(null), 3000)
  }

  const totalReceita = filtered.filter(t=>t.type==='receita').reduce((s,t)=>s+Number(t.amount),0)
  const totalDespesa = filtered.filter(t=>t.type==='despesa').reduce((s,t)=>s+Number(t.amount),0)

  const periodoLabel = filterMonth
    ? new Date(filterMonth + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
    : 'Todo o histórico'

  const empty = filtered.length === 0 && !loading

  return (
    <PageShell title="Exportar" icon={<Download size={20} className="text-primary" />}>
      <div className="pb-24 md:pb-6 space-y-5">

        {/* Linha de resumo do que será exportado */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div className="glass-card p-5">
            <div className="flex items-center gap-2 mb-3" style={{ color: 'var(--p-ink2)' }}>
              <ListChecks size={15} />
              <span className="text-xs uppercase tracking-wide">Transações</span>
            </div>
            <p className="font-display text-3xl" style={{ color: 'var(--p-ink)' }}>
              {loading ? '—' : filtered.length}
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--p-muted)' }}>registros no arquivo</p>
          </div>

          <div className="glass-card p-5">
            <div className="flex items-center gap-2 mb-3" style={{ color: 'var(--p-ink2)' }}>
              <Calendar size={15} />
              <span className="text-xs uppercase tracking-wide">Período</span>
            </div>
            <p className="font-display text-xl capitalize" style={{ color: 'var(--p-ink)' }}>
              {periodoLabel}
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--p-muted)' }}>intervalo selecionado</p>
          </div>

          <div className="glass-card p-5">
            <div className="flex items-center gap-2 mb-3" style={{ color: 'var(--p-ink2)' }}>
              <FileText size={15} />
              <span className="text-xs uppercase tracking-wide">Saldo do recorte</span>
            </div>
            <p className="font-display text-2xl" style={{ color: 'var(--p-pos)' }}>
              {loading ? '—' : fmt(totalReceita - totalDespesa)}
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--p-muted)' }}>receitas menos despesas</p>
          </div>
        </div>

        {/* Grade principal: opções à esquerda, ações à direita */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

          {/* Coluna de opções / filtros */}
          <div className="glass-card p-6 space-y-6">
            <div>
              <h3 className="font-display text-lg" style={{ color: 'var(--p-ink)' }}>Opções de exportação</h3>
              <p className="text-sm mt-1" style={{ color: 'var(--p-ink2)' }}>
                Escolha o período e revise os totais antes de gerar o arquivo.
              </p>
            </div>

            <div>
              <label className="text-xs uppercase tracking-wide" style={{ color: 'var(--p-muted)' }}>
                Filtrar por mês (opcional)
              </label>
              <div className="flex items-center gap-3 mt-2">
                <input
                  type="month"
                  value={filterMonth}
                  onChange={e => setFilterMonth(e.target.value)}
                  className="input-base py-2.5 text-sm flex-1"
                />
                {filterMonth && (
                  <button
                    onClick={() => setFilterMonth('')}
                    className="btn-secondary px-4 py-2 text-xs"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {/* Detalhe de receitas / despesas */}
            <div className="grid grid-cols-2 gap-4 pt-2 border-t" style={{ borderColor: 'var(--p-line)' }}>
              <div>
                <p className="text-xs uppercase tracking-wide" style={{ color: 'var(--p-muted)' }}>Receitas</p>
                <p className="font-display text-xl mt-1" style={{ color: 'var(--p-pos)' }}>
                  {loading ? '—' : fmt(totalReceita)}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide" style={{ color: 'var(--p-muted)' }}>Despesas</p>
                <p className="font-display text-xl mt-1" style={{ color: 'var(--p-neg)' }}>
                  {loading ? '—' : fmt(totalDespesa)}
                </p>
              </div>
            </div>
          </div>

          {/* Coluna de ações de exportação */}
          <div className="glass-card p-6 flex flex-col gap-4">
            <div>
              <h3 className="font-display text-lg" style={{ color: 'var(--p-ink)' }}>Gerar arquivo</h3>
              <p className="text-sm mt-1" style={{ color: 'var(--p-ink2)' }}>
                Baixe um relatório em PDF ou uma planilha compatível com Excel.
              </p>
            </div>

            {/* Card ação PDF */}
            <div
              className="rounded-2xl p-5 flex flex-col gap-4"
              style={{ background: 'var(--p-panel, var(--p-card2))', border: '1px solid var(--p-line)' }}
            >
              <div className="flex items-start gap-3">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: 'var(--p-accent-soft)', color: 'var(--p-accent)' }}
                >
                  <FileText size={20} />
                </div>
                <div className="flex-1">
                  <p className="font-display text-base" style={{ color: 'var(--p-ink)' }}>Relatório PDF</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--p-ink2)' }}>
                    Documento formatado pronto para imprimir ou compartilhar.
                  </p>
                </div>
              </div>
              <button
                onClick={exportPDF}
                disabled={!!exporting || filtered.length === 0}
                className={`w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-full font-semibold text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                  done === 'pdf' ? '' : 'btn-primary'
                }`}
                style={done === 'pdf' ? { background: 'var(--p-accent-soft)', color: 'var(--p-accent)' } : undefined}
              >
                {exporting === 'pdf' ? <Loader2 size={18} className="animate-spin" /> :
                 done === 'pdf' ? <CheckCircle2 size={18} /> : <FileText size={18} />}
                {exporting === 'pdf' ? 'Gerando PDF...' : done === 'pdf' ? 'PDF gerado!' : 'Exportar como PDF'}
              </button>
            </div>

            {/* Card ação CSV */}
            <div
              className="rounded-2xl p-5 flex flex-col gap-4"
              style={{ background: 'var(--p-panel, var(--p-card2))', border: '1px solid var(--p-line)' }}
            >
              <div className="flex items-start gap-3">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: 'var(--p-accent-soft)', color: 'var(--p-accent)' }}
                >
                  <FileSpreadsheet size={20} />
                </div>
                <div className="flex-1">
                  <p className="font-display text-base" style={{ color: 'var(--p-ink)' }}>Planilha CSV</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--p-ink2)' }}>
                    Dados brutos para abrir no Excel, Google Sheets ou Numbers.
                  </p>
                </div>
              </div>
              <button
                onClick={exportCSV}
                disabled={!!exporting || filtered.length === 0}
                className={`w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-full font-semibold text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                  done === 'csv' ? '' : 'btn-secondary'
                }`}
                style={done === 'csv' ? { background: 'var(--p-accent-soft)', color: 'var(--p-accent)' } : undefined}
              >
                {exporting === 'csv' ? <Loader2 size={18} className="animate-spin" /> :
                 done === 'csv' ? <CheckCircle2 size={18} /> : <FileSpreadsheet size={18} />}
                {exporting === 'csv' ? 'Gerando CSV...' : done === 'csv' ? 'CSV baixado!' : 'Exportar como CSV (Excel)'}
              </button>
            </div>

            {empty && (
              <div
                className="rounded-2xl p-6 text-center"
                style={{ border: '1px dashed var(--p-line)', color: 'var(--p-muted)' }}
              >
                <Download size={26} className="mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium">Nenhuma transação para exportar neste período</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </PageShell>
  )
}
