// Itens de navegação e títulos das páginas (rotas em inglês, textos em português).
export type NavIconName =
  | 'House'
  | 'ChartLineUp'
  | 'Receipt'
  | 'ArrowsClockwise'
  | 'Target'
  | 'Kanban'
  | 'Bank'
  | 'Tag'
  | 'ClockCounterClockwise'
  | 'GearSix'
  | 'ListChecks'
  | 'Note'
  | 'HandCoins'
  | 'CalendarCheck'

export interface NavItem {
  href: string
  label: string
  icon: NavIconName
}

export const MAIN_NAV: NavItem[] = [
  { href: '/dashboard', label: 'Início', icon: 'House' },
  { href: '/plan', label: 'Plano', icon: 'CalendarCheck' },
  { href: '/analysis', label: 'Análise', icon: 'ChartLineUp' },
  { href: '/transactions', label: 'Lançamentos', icon: 'Receipt' },
  { href: '/recurring', label: 'Recorrentes', icon: 'ArrowsClockwise' },
  { href: '/goals', label: 'Metas', icon: 'Target' },
  { href: '/debts', label: 'Dívidas', icon: 'HandCoins' },
  { href: '/notes', label: 'Notas', icon: 'Note' },
  { href: '/board', label: 'Quadro', icon: 'Kanban' },
  { href: '/accounts', label: 'Contas', icon: 'Bank' },
]

export const FOOT_NAV: NavItem[] = [
  { href: '/organize', label: 'Organizar', icon: 'ListChecks' },
  { href: '/activity', label: 'Atividade', icon: 'ClockCounterClockwise' },
  { href: '/settings', label: 'Ajustes', icon: 'GearSix' },
]

// folha "Mais" do celular
export const MORE_NAV: NavItem[] = [
  { href: '/plan', label: 'Plano', icon: 'CalendarCheck' },
  { href: '/debts', label: 'Dívidas', icon: 'HandCoins' },
  { href: '/notes', label: 'Notas', icon: 'Note' },
  { href: '/transactions', label: 'Lançamentos', icon: 'Receipt' },
  { href: '/recurring', label: 'Recorrentes', icon: 'ArrowsClockwise' },
  { href: '/board', label: 'Quadro', icon: 'Kanban' },
  { href: '/accounts', label: 'Contas', icon: 'Bank' },
  { href: '/organize', label: 'Organizar', icon: 'ListChecks' },
  { href: '/categories', label: 'Categorias', icon: 'Tag' },
  { href: '/activity', label: 'Atividade', icon: 'ClockCounterClockwise' },
  { href: '/settings', label: 'Ajustes', icon: 'GearSix' },
]

const TITLES: Record<string, string> = {
  '/dashboard': 'Início',
  '/analysis': 'Análise',
  '/transactions': 'Lançamentos',
  '/recurring': 'Recorrentes',
  '/goals': 'Metas',
  '/debts': 'Dívidas',
  '/plan': 'Plano',
  '/board': 'Quadro',
  '/notes': 'Notas',
  '/accounts': 'Contas',
  '/organize': 'Organizar',
  '/categories': 'Categorias',
  '/activity': 'Atividade',
  '/settings': 'Ajustes',
}

export function titleFor(pathname: string): string {
  const hit = Object.keys(TITLES).find((p) => pathname === p || pathname.startsWith(p + '/'))
  return hit ? TITLES[hit] : 'Poupi'
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + '/')
}
