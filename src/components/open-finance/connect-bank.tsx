'use client'

import { useEffect, useState } from 'react'
import {
  getLocalBanks,
  removeLocalBank,
  upsertLocalBank,
} from '@/lib/local-data'
import { importItem, syncAllBanks } from '@/lib/sync-banks'
import { Landmark, Loader2, CheckCircle2, AlertCircle, RefreshCw, Plus, Trash2, AlertTriangle } from 'lucide-react'

declare global {
  interface Window {
    PluggyConnect?: any
  }
}

const PLUGGY_CONNECT_SRC = 'https://cdn.pluggy.ai/pluggy-connect/latest/pluggy-connect.js'

function loadPluggyScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.PluggyConnect) return resolve()
    const script = document.createElement('script')
    script.src = PLUGGY_CONNECT_SRC
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Não foi possível carregar o widget da Pluggy. Verifique sua conexão.'))
    document.body.appendChild(script)
  })
}

const fmtMoney = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function ConnectBank() {
  const [banks, setBanks] = useState<any[]>([])
  const [busy, setBusy] = useState<string | null>(null) // 'connect' | 'sync' | itemId
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; msg: string } | null>(null)

  useEffect(() => {
    setBanks(getLocalBanks())
    // Semeia bancos já conectados na Pluggy (PLUGGY_ITEM_IDS no .env.local),
    // ex.: conexões feitas pelo MeuPluggy/dashboard sem passar pelo widget
    fetch('/api/open-finance/preconfigured')
      .then(r => (r.ok ? r.json() : { items: [] }))
      .then(data => {
        const known = new Set(getLocalBanks().map((b: any) => b.itemId))
        let added = false
        for (const item of data.items || []) {
          if (item.itemId && !known.has(item.itemId)) {
            upsertLocalBank({ itemId: item.itemId, name: item.name, status: 'ok' })
            added = true
          }
        }
        if (added) setBanks(getLocalBanks())
      })
      .catch(() => {})

    // Mantém a lista em sincronia quando o auto-sync atualiza saldos em segundo plano
    const onBanksChanged = () => setBanks(getLocalBanks())
    window.addEventListener('poupi:banks-changed', onBanksChanged)
    return () => window.removeEventListener('poupi:banks-changed', onBanksChanged)
  }, [])

  function refreshBanks() {
    setBanks(getLocalBanks())
  }

  // Abre o widget da Pluggy. Sem itemId conecta um banco novo;
  // com itemId reabre aquele banco para renovar o consentimento.
  async function openWidget(itemId?: string) {
    setBusy(itemId || 'connect')
    setAlert(null)
    try {
      const res = await fetch('/api/open-finance/connect-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(itemId ? { itemId } : {}),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Falha ao gerar token de conexão.')

      await loadPluggyScript()

      const pluggy = new window.PluggyConnect({
        connectToken: data.accessToken,
        // Plano trial só conecta via MeuPluggy (proxy dos bancos já autorizados em meu.pluggy.ai);
        // conector real de banco exige plano pago. includeSandbox=true deixa o MeuPluggy disponível.
        includeSandbox: true,
        onSuccess: async ({ item }: any) => {
          setBusy(item.id)
          try {
            upsertLocalBank({ itemId: item.id, name: item.connector?.name || 'Banco', status: 'ok' })
            refreshBanks()
            const count = await importItem(item.id, { refresh: true })
            setAlert({ type: 'success', msg: `✅ ${item.connector?.name || 'Banco'} conectado — ${count} transações novas!` })
          } catch (e: any) {
            setAlert({ type: 'error', msg: e.message })
          } finally {
            refreshBanks()
            setBusy(null)
          }
        },
        onError: () => {
          setAlert({ type: 'error', msg: 'Erro na conexão com o banco. Tente novamente.' })
          setBusy(null)
        },
      })
      pluggy.init()
    } catch (e: any) {
      setAlert({ type: 'error', msg: e.message || 'Erro ao conectar.' })
      setBusy(null)
    }
  }

  // Reimporta transações + saldo de todos os bancos (força dados frescos na Pluggy)
  async function syncAll() {
    if (!banks.length) return
    setBusy('sync')
    setAlert(null)

    const { imported, reconnect, errors } = await syncAllBanks({ refresh: true })
    refreshBanks()
    setBusy(null)

    if (errors.length) {
      setAlert({ type: 'error', msg: errors[0] })
    } else if (reconnect.length) {
      setAlert({ type: 'error', msg: `⚠️ Consentimento expirado: ${reconnect.join(', ')}. Clique em "Reconectar".${imported > 0 ? ` (${imported} transações novas dos demais bancos)` : ''}` })
    } else {
      setAlert({ type: 'success', msg: imported > 0 ? `✅ Saldo atualizado — ${imported} transações novas!` : '✅ Saldo atualizado — nenhuma transação nova.' })
    }
  }

  function handleRemove(itemId: string) {
    removeLocalBank(itemId)
    refreshBanks()
  }

  const fmtDate = (iso?: string) =>
    iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
          <Landmark size={18} className="text-primary" />
        </div>
        <div className="flex-1">
          <h2 className="text-sm font-bold text-foreground">Open Finance</h2>
          <p className="text-xs text-muted-foreground">Conecte seus bancos e importe as transações automaticamente</p>
        </div>
        {banks.length > 0 && (
          <button
            onClick={syncAll}
            disabled={!!busy}
            className="flex items-center gap-1.5 text-xs font-semibold text-primary hover:bg-primary/10 px-3 py-2 rounded-xl transition disabled:opacity-50"
            title="Reimportar transações de todos os bancos"
          >
            {busy === 'sync' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            Sincronizar
          </button>
        )}
      </div>

      {/* Bancos conectados */}
      {banks.length > 0 && (
        <div className="space-y-2">
          {banks.map(bank => (
            <div key={bank.itemId} className="flex items-center gap-3 p-3 rounded-xl bg-secondary/40">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground truncate">{bank.name || 'Banco'}</p>
                {typeof bank.balance === 'number' && (
                  <p className="text-[13px] font-bold text-foreground">
                    {fmtMoney(bank.balance)}
                    {bank.creditBalance > 0 && (
                      <span className="text-[11px] font-semibold text-muted-foreground"> · fatura {fmtMoney(bank.creditBalance)}</span>
                    )}
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground">Atualizado: {fmtDate(bank.lastSync)}</p>
              </div>

              {bank.status === 'reconnect' ? (
                <button
                  onClick={() => openWidget(bank.itemId)}
                  disabled={!!busy}
                  className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1.5 rounded-full transition hover:bg-amber-500/20 disabled:opacity-50"
                >
                  {busy === bank.itemId ? <Loader2 size={11} className="animate-spin" /> : <AlertTriangle size={11} />}
                  Reconectar
                </button>
              ) : (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  {busy === bank.itemId ? <Loader2 size={11} className="animate-spin" /> : <CheckCircle2 size={11} />}
                  Conectado
                </span>
              )}

              <button
                onClick={() => handleRemove(bank.itemId)}
                disabled={!!busy}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition disabled:opacity-50"
                title="Remover banco (as transações já importadas são mantidas)"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      <button
        onClick={() => openWidget()}
        disabled={!!busy}
        className="w-full btn-primary py-3 rounded-xl gap-2 justify-center disabled:opacity-60"
      >
        {busy === 'connect' ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Abrindo conexão...
          </>
        ) : (
          <>
            <Plus size={16} />
            {banks.length > 0 ? 'Conectar outro banco' : 'Conectar banco'}
          </>
        )}
      </button>

      {alert && (
        <div className={`flex items-center gap-2 text-xs rounded-xl p-3 ${alert.type === 'success' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-destructive/10 text-destructive'}`}>
          {alert.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          <span>{alert.msg}</span>
        </div>
      )}
    </div>
  )
}
