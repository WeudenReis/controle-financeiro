import { Icon } from './icon'
import { cn } from '@/lib/utils'

interface EmptyStateProps {
  // nome do ícone do mapa (icon.tsx)
  icon?: string
  title: string
  text?: string
  // botões
  children?: React.ReactNode
  className?: string
}

// Estado vazio: diz o que fazer e traz o botão.
export function EmptyState({ icon = 'DotsThreeCircle', title, text, children, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-4 py-10 text-center', className)}>
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-pill bg-p-surface-2 text-p-ink">
        <Icon name={icon} size={24} />
      </span>
      <h2 className="text-lg font-semibold">{title}</h2>
      {text && <p className="mt-1 max-w-[46ch] text-base text-p-ink-2">{text}</p>}
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  )
}
