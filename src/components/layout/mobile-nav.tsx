'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { DotsThreeOutline, House, Plus, ChartLineUp, Target } from '@phosphor-icons/react'
import { Sheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { MORE_NAV, isActive, titleFor } from './nav'
import { NavGlyph } from './nav-glyph'
import { useRegister } from './register-provider'
import { TOP_ACTION_ID } from './page-shell'
import { useTabLink } from './scroll-memory'
import { SyncStatus } from './sync-status'

// Barra de cima do celular: 56px, título da página e estado da sincronização.
export function MobileTopBar() {
  const pathname = usePathname()
  return (
    <header className="sticky top-0 z-30 border-b border-p-line bg-p-surface pt-safe lg:hidden">
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        <span className="font-serif text-[24px] leading-none" aria-hidden>
          {titleFor(pathname)}
        </span>
        <div className="flex items-center gap-2">
          <SyncStatus />
          <div id={TOP_ACTION_ID} className="flex items-center gap-2" />
        </div>
      </div>
    </header>
  )
}

const MORE_PATHS = ['/plan', '/debts', '/notes', '/transactions', '/recurring', '/board', '/accounts', '/organize', '/categories', '/activity', '/settings']

function Tab({ href, label, active, children }: { href: string; label: string; active: boolean; children: React.ReactNode }) {
  const tab = useTabLink(href)
  return (
    <Link
      {...tab}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'mx-auto flex h-14 w-full max-w-[72px] flex-col items-center justify-center gap-0.5 rounded-ctl text-xs font-medium transition-colors',
        active ? 'bg-p-brand text-p-brand-ink' : 'text-p-ink-2',
      )}
    >
      {children}
      {label}
    </Link>
  )
}

// Barra de baixo: 64px + área segura. Início, Análise, "+", Metas, Mais.
export function MobileBottomBar() {
  const pathname = usePathname()
  const register = useRegister()
  const [moreOpen, setMoreOpen] = useState(false)
  const link = useTabLink()
  const moreActive = MORE_PATHS.some((p) => isActive(pathname, p))
  const on = (href: string) => isActive(pathname, href)

  return (
    <>
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-p-line bg-p-surface pb-safe lg:hidden">
        <div className="grid h-16 grid-cols-5 items-center px-2">
          <Tab href="/dashboard" label="Início" active={on('/dashboard')}>
            <House size={22} weight="fill" aria-hidden />
          </Tab>
          <Tab href="/analysis" label="Análise" active={on('/analysis')}>
            <ChartLineUp size={22} weight="fill" aria-hidden />
          </Tab>
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => register.open()}
              aria-label="Registrar"
              className="flex h-12 w-12 items-center justify-center rounded-pill bg-p-brand text-p-brand-ink transition-colors hover:bg-p-brand-2"
            >
              <Plus size={24} weight="bold" aria-hidden />
            </button>
          </div>
          <Tab href="/goals" label="Metas" active={on('/goals')}>
            <Target size={22} weight="fill" aria-hidden />
          </Tab>
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            className={cn(
              'mx-auto flex h-14 w-full max-w-[72px] flex-col items-center justify-center gap-0.5 rounded-ctl text-xs font-medium transition-colors',
              moreActive ? 'bg-p-brand text-p-brand-ink' : 'text-p-ink-2',
            )}
          >
            <DotsThreeOutline size={22} weight="fill" aria-hidden />
            Mais
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Mais">
        <nav aria-label="Mais telas" className="grid gap-1 pb-2">
          {MORE_NAV.map((item) => {
            const active = isActive(pathname, item.href)
            return (
              <Link
                key={item.href}
                {...link(item.href, () => setMoreOpen(false))}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-12 items-center gap-3 rounded-ctl px-3 text-base font-medium transition-colors',
                  active ? 'bg-p-brand text-p-brand-ink' : 'text-p-ink hover:bg-p-surface-2',
                )}
              >
                <NavGlyph name={item.icon} weight="fill" />
                {item.label}
              </Link>
            )
          })}
        </nav>
      </Sheet>
    </>
  )
}
