import { cn } from '@/lib/utils'

interface PageShellProps {
  title: string
  // ação principal: à direita do título no computador; no celular fica de fora (o "+" da barra de baixo registra)
  action?: React.ReactNode
  // true = mostra a ação também no celular, numa linha própria
  actionOnMobile?: boolean
  children: React.ReactNode
}

// Cabeçalho de página igual para todas as telas. No celular o título vai na barra de cima.
export function PageShell({ title, action, actionOnMobile = false, children }: PageShellProps) {
  const showHeaderOnMobile = !!action && actionOnMobile
  return (
    <div>
      <div className={cn('flex items-center justify-between gap-4 lg:mb-6', showHeaderOnMobile ? 'mb-4' : 'max-lg:mb-0')}>
        <h1 className="p-title max-lg:sr-only">{title}</h1>
        {action && <div className={cn('ml-auto flex flex-wrap items-center justify-end gap-2 max-sm:[&>button:not(:only-child)]:flex-1 max-sm:[&>button:not(:only-child)]:px-3', actionOnMobile ? 'max-sm:w-full' : 'max-lg:hidden')}>{action}</div>}
      </div>
      {children}
    </div>
  )
}
