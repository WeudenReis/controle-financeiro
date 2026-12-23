'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { DiscreetToggle } from '@/components/ui/discreet-toggle'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { FOOT_NAV, MAIN_NAV, isActive, type NavItem } from './nav'
import { NavGlyph } from './nav-glyph'
import { useTabLink } from './scroll-memory'
import { SyncStatus } from './sync-status'

function Item({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isActive(pathname, item.href)
  const tab = useTabLink(item.href)
  return (
    <Link
      {...tab}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-11 items-center gap-3 rounded-ctl px-3 text-base font-medium transition-colors',
        active ? 'bg-p-side-active text-p-side-active-ink' : 'text-p-side-ink-2 hover:bg-p-side-2 hover:text-p-side-ink',
      )}
    >
      <NavGlyph name={item.icon} weight="fill" />
      {item.label}
    </Link>
  )
}

// Computador (a partir de 1024px): barra fixa de 240px em verde-pinho nos dois temas.
export function Sidebar() {
  const pathname = usePathname()
  return (
    <aside className="on-side fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col bg-p-side text-p-side-ink lg:flex">
      <div className="flex h-16 shrink-0 items-center px-6">
        <Link href="/dashboard" className="font-serif text-[30px] leading-none" aria-label="Poupi, ir para o início">
          Poupi
        </Link>
      </div>
      <nav aria-label="Principal" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-2">
        {MAIN_NAV.map((item) => (
          <Item key={item.href} item={item} pathname={pathname} />
        ))}
      </nav>
      <div className="shrink-0 border-t border-p-side-line px-3 py-3">
        <nav aria-label="Secundário" className="flex flex-col gap-1">
          {FOOT_NAV.map((item) => (
            <Item key={item.href} item={item} pathname={pathname} />
          ))}
        </nav>
        <div className="mt-2 flex items-center justify-between gap-2 px-3">
          <div className="-ml-3 flex">
            <ThemeToggle onSide />
            <DiscreetToggle onSide />
          </div>
          <SyncStatus onSide />
        </div>
      </div>
    </aside>
  )
}
