'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { getLocalBanks, getRealBalance } from '@/lib/local-data'
import { CreditCard, Wallet, Plus, RefreshCw } from 'lucide-react'
import { syncAllBanks } from '@/lib/sync-banks'
import { bankBrand } from '@/lib/bank-brands'
import BankLogo from '@/components/home/bank-logo'

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

function splitMoney(v: number) {
  const s = fmt(v)
  const m = s.match(/^(.*)(,\d{2})$/)
  return m ? { main: m[1], cents: m[2] } : { main: s, cents: '' }
}

export default function AccountsClient() {
  const [banks, setBanks] = useState<any[]>([])
  const [balance, setBalance] = useState<{ bank: number; credit: number; hasData: boolean }>({ bank: 0, credit: 0, hasData: false })
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    const load = () => { setBanks(getLocalBanks()); setBalance(getRealBalance()) }
    load()
    window.addEventListener('poupi:banks-changed', load)
    return () => window.removeEventListener('poupi:banks-changed', load)
  }, [])

  const patrimonio = balance.bank
  const money = useMemo(() => splitMoney(patrimonio), [patrimonio])
  const contasCount = banks.filter(b => typeof b.balance === 'number').length
  const cartoesCount = banks.filter(b => (b.creditBalance || 0) > 0 || (b.accounts || []).some((a: any) => a.type === 'CREDIT')).length

  async function handleSync() {
    setSyncing(true)
    try { await syncAllBanks({ refresh: true }) } finally { setSyncing(false) }
  }

  return (
    <div className="space-y-6">
      {/* Patrimônio */}
      <div className="grain relative overflow-hidden p-7 md:p-9" style={{ borderRadius: 24, background: 'linear-gradient(158deg, var(--card-a), var(--card-b))', border: '1px solid var(--p-line)', boxShadow: 'var(--p-shadow)' }}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[12px] uppercase tracking-[0.14em]" style={{ color: 'var(--p-ink2)', fontWeight: 500 }}>Patrimônio</p>
            <p className="font-display leading-none mt-2" style={{ color: 'var(--p-ink)', fontSize: 'clamp(40px, 6vw, 60px)' }}>
              {money.main}{money.cents && <span style={{ fontSize: '0.58em', color: 'var(--p-ink2)' }}>{money.cents}</span>}
            </p>
            <p className="text-[13px] mt-3" style={{ color: 'var(--p-ink2)' }}>
              {contasCount} {contasCount === 1 ? 'conta' : 'contas'}{cartoesCount > 0 ? ` · ${cartoesCount} ${cartoesCount === 1 ? 'cartão' : 'cartões'}` : ''}
              {balance.credit > 0 && <> · fatura {fmt(balance.credit)}</>}
            </p>
          </div>
          <button onClick={handleSync} disabled={syncing} className="btn-secondary px-4 py-2.5 text-[13px] shrink-0" style={{ color: 'var(--p-ink)' }}>
            <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} /> {syncing ? 'Atualizando' : 'Atualizar'}
          </button>
        </div>
      </div>

      {/* Lista de contas */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[13px] uppercase tracking-[0.14em]" style={{ color: 'var(--p-ink2)', fontWeight: 500 }}>Contas conectadas</h2>
          <Link href="/settings" className="inline-flex items-center gap-1 text-[13px]" style={{ color: 'var(--p-accent)' }}>
            <Plus size={14} /> Conectar conta
          </Link>
        </div>

        {banks.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {banks.map(bank => {
              const brand = bankBrand(bank.name)
              const bankAccounts = (bank.accounts || []).filter((a: any) => a.type !== 'CREDIT')
              const hasCredit = (bank.creditBalance || 0) > 0
              return (
                <div key={bank.itemId} className="glass-card p-5 relative overflow-hidden">
                  <span className="absolute left-0 top-0 bottom-0 w-1" style={{ background: brand.badgeBg }} />
                  <div className="flex items-center gap-3 mb-4 pl-2">
                    <BankLogo name={bank.name} size={40} />
                    <div className="min-w-0">
                      <p className="text-[15px] truncate" style={{ color: 'var(--p-ink)', fontWeight: 600 }}>{bank.name || 'Banco'}</p>
                      <p className="text-[11.5px]" style={{ color: 'var(--p-muted)' }}>
                        {bank.lastSync ? `Atualizado ${new Date(bank.lastSync).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : 'Conectado'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5 pl-2">
                    {bankAccounts.length > 0 ? bankAccounts.map((a: any, i: number) => (
                      <div key={i} className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--p-ink2)' }}>
                          <Wallet size={13} style={{ color: 'var(--p-muted)' }} />
                          {a.subtype === 'CHECKING_ACCOUNT' ? 'Conta corrente' : a.subtype === 'SAVINGS_ACCOUNT' ? 'Poupança' : 'Conta'}
                        </span>
                        <span className="font-display text-[15px]" style={{ color: 'var(--p-ink)' }}>{fmt(Number(a.balance) || 0)}</span>
                      </div>
                    )) : (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[13px]" style={{ color: 'var(--p-ink2)' }}>Saldo</span>
                        <span className="font-display text-[15px]" style={{ color: 'var(--p-ink)' }}>{typeof bank.balance === 'number' ? fmt(bank.balance) : '—'}</span>
                      </div>
                    )}

                    {hasCredit && (
                      <div className="flex items-center justify-between gap-3 pt-2.5" style={{ borderTop: '1px solid var(--p-line)' }}>
                        <span className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--p-ink2)' }}>
                          <CreditCard size={13} style={{ color: 'var(--p-neg)' }} /> Fatura do cartão
                        </span>
                        <span className="font-display text-[15px]" style={{ color: 'var(--p-neg)' }}>{fmt(bank.creditBalance)}</span>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="glass-card p-10 text-center">
            <Wallet size={28} className="mx-auto mb-3" style={{ color: 'var(--p-muted)' }} />
            <p className="text-[15px]" style={{ color: 'var(--p-ink2)' }}>Nenhuma conta conectada</p>
            <Link href="/settings" className="btn-primary px-6 py-3 text-[14px] mt-4 inline-flex">
              <Plus size={16} /> Conectar via Open Finance
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
