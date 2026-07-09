"use client"

import { ReactNode, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useTheme } from 'next-themes'
import Chatbot from '@/components/ui/chatbot'
import BankAutoSync from '@/components/open-finance/bank-auto-sync'
import { getLocalProfile, getLocalTransactions } from '@/lib/local-data'
import {
  Home, Wallet, ArrowLeftRight, Target, Heart,
  Tag, CalendarRange, BarChart3, Receipt, Download,
  Plus, Menu, Sun, Moon,
} from 'lucide-react'

// Navegação principal (identidade do design: Início · Contas · Pagamentos · Metas · A dois)
const NAV = [
  { href: '/dashboard', label: 'Início', icon: Home },
  { href: '/accounts', label: 'Contas', icon: Wallet },
  { href: '/payments', label: 'Pagamentos', icon: ArrowLeftRight },
  { href: '/goals', label: 'Metas', icon: Target },
  { href: '/couple', label: 'A dois', icon: Heart },
]

// Menu "Mais": funções que continuam disponíveis, fora do menu principal
const MORE_LINKS = [
  { href: '/transactions', label: 'Lançamentos', icon: Receipt },
  { href: '/categories', label: 'Categorias', icon: Tag },
  { href: '/planning', label: 'Planejamento', icon: CalendarRange },
  { href: '/reports', label: 'Relatórios', icon: BarChart3 },
  { href: '/export', label: 'Exportar', icon: Download },
]

// Monograma da marca: quadradinho dourado com "P" serifado
export function Wordmark({ size = 34 }: { size?: number }) {
  return (
    <span
      className="inline-flex items-center justify-center font-display shrink-0"
      style={{ width: size, height: size, borderRadius: size * 0.32, background: 'var(--p-accent)', color: 'var(--p-accent-ink)', fontSize: size * 0.56, lineHeight: 1 }}
    >
      P
    </span>
  )
}

export function computeStreak(transactions: any[]): number {
  const byDay = new Map<string, number>()
  for (const t of transactions) {
    const day = String(t.date).slice(0, 10)
    const delta = t.type === 'despesa' ? -Number(t.amount) : Number(t.amount)
    byDay.set(day, (byDay.get(day) || 0) + delta)
  }
  let streak = 0
  const d = new Date()
  for (let i = 0; i < 90; i++) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const delta = byDay.get(key)
    if (delta !== undefined) {
      if (delta < 0) break
      streak++
    }
    d.setDate(d.getDate() - 1)
  }
  return streak
}

function ThemeButton() {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted) return <div className="w-10 h-10" />
  const dark = theme === 'dark'
  return (
    <button
      onClick={() => {
        const next = dark ? 'light' : 'dark'
        setTheme(next)
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#12211B' : '#F1EEE6')
      }}
      className="w-10 h-10 rounded-full flex items-center justify-center"
      style={{ background: 'var(--p-panel)', border: '1px solid var(--p-line2)', color: 'var(--p-ink2)' }}
      title={dark ? 'Tema claro' : 'Tema escuro'}
      aria-label="Alternar tema"
    >
      {dark ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  )
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [initial, setInitial] = useState('P')
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    const recompute = () => {
      const name = (getLocalProfile()?.full_name || '').trim()
      setInitial(name && name !== 'Modo Local' ? name[0].toUpperCase() : 'P')
    }
    recompute()
    window.addEventListener('poupi:tx-changed', recompute)
    return () => window.removeEventListener('poupi:tx-changed', recompute)
  }, [pathname])

  // fecha o menu Mais ao trocar de rota
  useEffect(() => { setMoreOpen(false) }, [pathname])

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/')
  const moreActive = MORE_LINKS.some(l => isActive(l.href))

  return (
    <div className="page-bg min-h-screen flex flex-col">
      {/* ── Top bar (desktop) ── */}
      <header className="glass-header sticky top-0 z-40 hidden lg:block">
        <div className="max-w-[1680px] mx-auto px-8 py-4 flex items-center gap-5">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <Wordmark size={34} />
            <span className="font-display text-[24px] tracking-tight" style={{ color: 'var(--p-ink)' }}>Poupi</span>
          </Link>

          <nav className="flex items-center gap-1 ml-4">
            {NAV.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className="px-3.5 py-2 rounded-full text-[14px] transition whitespace-nowrap"
                style={isActive(item.href)
                  ? { background: 'var(--p-accent-soft)', color: 'var(--p-accent)', fontWeight: 600 }
                  : { color: 'var(--p-ink2)', fontWeight: 500 }}
                onMouseEnter={e => { if (!isActive(item.href)) (e.currentTarget as HTMLElement).style.background = 'var(--p-panel)' }}
                onMouseLeave={e => { if (!isActive(item.href)) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
              >
                {item.label}
              </Link>
            ))}
            {/* Mais (dropdown) */}
            <div className="relative">
              <button
                onClick={() => setMoreOpen(o => !o)}
                className="px-3.5 py-2 rounded-full text-[14px] whitespace-nowrap"
                style={moreActive ? { background: 'var(--p-accent-soft)', color: 'var(--p-accent)', fontWeight: 600 } : { color: 'var(--p-ink2)', fontWeight: 500 }}
                aria-expanded={moreOpen}
              >
                Mais
              </button>
              {moreOpen && (
                <div className="absolute left-0 top-full mt-2 w-52 rounded-2xl p-2 z-50" style={{ background: 'var(--p-card)', border: '1px solid var(--p-line2)', boxShadow: 'var(--p-shadow)' }}>
                  {MORE_LINKS.map(item => {
                    const Icon = item.icon
                    return (
                      <Link key={item.href} href={item.href} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px]"
                        style={isActive(item.href) ? { background: 'var(--p-accent-soft)', color: 'var(--p-accent)', fontWeight: 600 } : { color: 'var(--p-ink2)', fontWeight: 500 }}>
                        <Icon size={17} /> {item.label}
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          </nav>

          <div className="flex items-center gap-3 ml-auto shrink-0">
            <ThemeButton />
            <Link href="/settings" className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-display"
              style={{ background: 'var(--p-panel)', border: '1px solid var(--p-line2)', color: 'var(--p-ink)' }} title="Ajustes">
              {initial}
            </Link>
          </div>
        </div>
      </header>

      {/* ── Header mobile ── */}
      <header className="glass-header sticky top-0 z-40 lg:hidden">
        <div className="px-5 py-3.5 flex items-center gap-3">
          <Link href="/dashboard" className="flex items-center gap-2">
            <Wordmark size={30} />
            <span className="font-display text-[20px] tracking-tight" style={{ color: 'var(--p-ink)' }}>Poupi</span>
          </Link>
          <div className="flex items-center gap-2 ml-auto">
            <ThemeButton />
            <Link href="/settings" className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-display"
              style={{ background: 'var(--p-panel)', border: '1px solid var(--p-line2)', color: 'var(--p-ink)' }}>
              {initial}
            </Link>
          </div>
        </div>
      </header>

      {/* ── Conteúdo ── */}
      <main className="flex-1 w-full pb-24 lg:pb-8">{children}</main>

      {/* ── Tab bar (mobile) com FAB central ── */}
      <nav className="glass-nav-mobile fixed bottom-0 inset-x-0 z-40 lg:hidden">
        <div className="grid grid-cols-5 items-end px-2 pt-2.5 pb-safe">
          {[NAV[0], NAV[1]].map(item => {
            const Icon = item.icon
            const active = isActive(item.href)
            return (
              <Link key={item.href} href={item.href} className="flex flex-col items-center gap-1 py-1">
                <Icon size={20} style={{ color: active ? 'var(--p-accent)' : 'var(--p-muted)' }} strokeWidth={active ? 2.4 : 1.8} />
                <span className="text-[10.5px]" style={{ color: active ? 'var(--p-accent)' : 'var(--p-muted)', fontWeight: active ? 600 : 500 }}>{item.label}</span>
              </Link>
            )
          })}

          <div className="flex justify-center">
            <button onClick={() => router.push('/dashboard?new=1')} className="w-[52px] h-[52px] rounded-full flex items-center justify-center -mt-6"
              style={{ background: 'var(--p-accent)', color: 'var(--p-accent-ink)', boxShadow: '0 8px 20px rgba(0,0,0,.4)' }} aria-label="Novo lançamento">
              <Plus size={24} strokeWidth={2.4} />
            </button>
          </div>

          {[NAV[3]].map(item => {
            const Icon = item.icon
            const active = isActive(item.href)
            return (
              <Link key={item.href} href={item.href} className="flex flex-col items-center gap-1 py-1">
                <Icon size={20} style={{ color: active ? 'var(--p-accent)' : 'var(--p-muted)' }} strokeWidth={active ? 2.4 : 1.8} />
                <span className="text-[10.5px]" style={{ color: active ? 'var(--p-accent)' : 'var(--p-muted)', fontWeight: active ? 600 : 500 }}>{item.label}</span>
              </Link>
            )
          })}

          <button onClick={() => setMoreOpen(o => !o)} className="flex flex-col items-center gap-1 py-1" aria-label="Mais opções" aria-expanded={moreOpen}>
            <Menu size={20} style={{ color: moreActive || moreOpen ? 'var(--p-accent)' : 'var(--p-muted)' }} strokeWidth={moreActive ? 2.4 : 1.8} />
            <span className="text-[10.5px]" style={{ color: moreActive || moreOpen ? 'var(--p-accent)' : 'var(--p-muted)', fontWeight: moreActive ? 600 : 500 }}>Mais</span>
          </button>
        </div>
      </nav>

      {/* Menu "Mais" (mobile) — inclui Pagamentos/A dois + funções extras */}
      {moreOpen && (
        <div className="fixed bottom-24 right-4 z-50 w-64 rounded-2xl p-2 lg:hidden" style={{ background: 'var(--p-card)', border: '1px solid var(--p-line2)', boxShadow: 'var(--p-shadow)' }}>
          {[NAV[2], NAV[4], ...MORE_LINKS].map(item => {
            const Icon = item.icon
            const active = isActive(item.href)
            return (
              <Link key={item.href} href={item.href} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px]"
                style={active ? { background: 'var(--p-accent-soft)', color: 'var(--p-accent)', fontWeight: 600 } : { color: 'var(--p-ink2)', fontWeight: 500 }}>
                <Icon size={18} /> {item.label}
              </Link>
            )
          })}
        </div>
      )}

      <Chatbot />
      <BankAutoSync />
    </div>
  )
}
