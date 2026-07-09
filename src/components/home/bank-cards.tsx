'use client'

import Link from 'next/link'
import { Plus } from 'lucide-react'
import { bankBrand } from '@/lib/bank-brands'

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

function BankCard({ bank, top, z }: { bank: any; top: number; z: number }) {
  const brand = bankBrand(bank.name)
  const inset = Math.max(0, 24 - top / 2)
  return (
    <div
      className="absolute overflow-hidden"
      style={{ top, left: inset, right: inset, height: 178, borderRadius: 18, background: brand.gradient, boxShadow: '0 16px 32px rgba(0,0,0,.4)', zIndex: z }}
    >
      {/* brilho */}
      <div className="absolute inset-0 pointer-events-none" style={{ background: 'linear-gradient(125deg,rgba(255,255,255,.16),transparent 46%)' }} />
      <div className="relative h-full p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* monograma da marca */}
            <span className="inline-flex items-center justify-center shrink-0" style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(0,0,0,.28)', color: brand.cardText, fontWeight: 800, fontSize: brand.initials.length > 1 ? 12 : 15, lineHeight: 1 }}>
              {brand.initials}
            </span>
            <span className="text-[16px] truncate" style={{ color: brand.cardText, fontWeight: 700 }}>{bank.name || 'Banco'}</span>
          </div>
          <span className="text-[9.5px] uppercase tracking-[0.14em] shrink-0" style={{ color: brand.cardSub }}>Conta</span>
        </div>
        {/* chip */}
        <div className="w-9 h-6 rounded-md" style={{ background: 'linear-gradient(135deg,rgba(255,255,255,.55),rgba(255,255,255,.2))' }} />
        <div className="flex items-end justify-between">
          <span className="font-display text-[22px]" style={{ color: '#fff' }}>{typeof bank.balance === 'number' ? fmt(bank.balance) : '—'}</span>
          <span className="text-[11px]" style={{ color: brand.cardSub, letterSpacing: '0.1em' }}>•••• ••••</span>
        </div>
      </div>
    </div>
  )
}

export default function BankCards({ banks }: { banks: any[] }) {
  const height = banks.length > 0 ? 178 + (banks.length - 1) * 46 + 8 : 178

  return (
    <div className="glass-card p-6 flex flex-col h-full">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-[13px] uppercase tracking-[0.14em]" style={{ color: 'var(--p-ink2)', fontWeight: 500 }}>Seus cartões</h2>
        <Link href="/accounts" className="inline-flex items-center gap-1 text-[12px] rounded-full px-2.5 py-1" style={{ color: 'var(--p-accent)', border: '1px solid var(--p-line2)' }}>
          <Plus size={13} /> Ver contas
        </Link>
      </div>

      {banks.length > 0 ? (
        <div className="relative w-full" style={{ height }}>
          {banks.map((bank, i) => (
            <BankCard key={bank.itemId || i} bank={bank} top={i * 46} z={i + 1} />
          ))}
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
          <div className="w-full max-w-[280px] h-[150px] rounded-2xl flex flex-col items-center justify-center gap-2" style={{ background: 'linear-gradient(150deg,#2E6E59,#12211B)', border: '1px solid var(--p-line2)' }}>
            <p className="text-[14px]" style={{ color: 'var(--p-ink)' }}>Nenhum cartão ainda</p>
            <Link href="/settings" className="text-[13px]" style={{ color: 'var(--p-accent)' }}>Conectar banco →</Link>
          </div>
        </div>
      )}
    </div>
  )
}
