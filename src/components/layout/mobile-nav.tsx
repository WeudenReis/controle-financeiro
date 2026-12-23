'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ChartLineUp, DotsThreeOutline, House, Plus, Target, type Icon as PhosphorIcon } from '@phosphor-icons/react'
import { DiscreetToggle } from '@/components/ui/discreet-toggle'
import { Sheet } from '@/components/ui/sheet'
import { longDay } from '@/lib/client/format'
import { useNow } from '@/lib/client/use-reminders'
import { todayBR } from '@/lib/domain/dates'
import { cn } from '@/lib/utils'
import { MORE_NAV, isActive, titleFor } from './nav'
import { NavGlyph } from './nav-glyph'
import { useRegister } from './register-provider'
import { TOP_ACTION_ID } from './page-shell'
import { useTabLink } from './scroll-memory'
import { SyncStatus } from './sync-status'

// Barra de cima do celular: o alto da capa. 56px, título da página (no Início, o dia) e a ação dela.
export function MobileTopBar() {
  const pathname = usePathname()
  const now = useNow()
  // o HTML do servidor não sabe que dia é: só depois de montar
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  const title = !isActive(pathname, '/dashboard') ? titleFor(pathname) : ready ? longDay(todayBR(now)) : ''
  return (
    <header className="p-capa sticky top-0 z-30 pt-safe lg:hidden">
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        <span className="truncate font-serif text-[26px] leading-[1.35]" aria-hidden>
          {title}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <SyncStatus />
          {!isActive(pathname, '/notes') && <DiscreetToggle className="-mr-2.5" />}
          <div id={TOP_ACTION_ID} className="flex items-center gap-2" />
        </div>
      </div>
    </header>
  )
}

const MORE_PATHS = ['/plan', '/debts', '/notes', '/transactions', '/recurring', '/board', '/accounts', '/organize', '/categories', '/activity', '/settings']

const TAB = 'mx-auto flex h-14 w-full max-w-[76px] flex-col items-center justify-center gap-1 rounded-ctl text-xs font-medium transition-colors'

// escolhido: pílula sólida atrás do ícone, na cor da barra lateral do computador
function TabFace({ icon: Glyph, label, active }: { icon: PhosphorIcon; label: string; active: boolean }) {
  return (
    <>
      <span className={cn('flex h-7 w-14 items-center justify-center rounded-pill transition-colors', active && 'bg-p-brand text-p-brand-ink')}>
        <Glyph size={22} weight="fill" aria-hidden />
      </span>
      {label}
    </>
  )
}

function Tab({ href, label, icon, active }: { href: string; label: string; icon: PhosphorIcon; active: boolean }) {
  const tab = useTabLink(href)
  return (
    <Link {...tab} aria-current={active ? 'page' : undefined} className={cn(TAB, active ? 'text-p-ink' : 'text-p-ink-2')}>
      <TabFace icon={icon} label={label} active={active} />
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
      <nav aria-label="Principal" className="p-capa fixed inset-x-0 bottom-0 z-30 pb-safe lg:hidden">
        <div className="grid h-16 grid-cols-5 items-center px-2">
          <Tab href="/dashboard" label="Início" icon={House} active={on('/dashboard')} />
          <Tab href="/analysis" label="Análise" icon={ChartLineUp} active={on('/analysis')} />
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => register.open()}
              aria-label="Registrar"
              className="flex h-12 w-12 items-center justify-center rounded-pill bg-p-ink text-p-side transition-colors hover:bg-white"
            >
              <Plus size={24} weight="bold" aria-hidden />
            </button>
          </div>
          <Tab href="/goals" label="Metas" icon={Target} active={on('/goals')} />
          <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" className={cn(TAB, moreActive ? 'text-p-ink' : 'text-p-ink-2')}>
            <TabFace icon={DotsThreeOutline} label="Mais" active={moreActive} />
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
