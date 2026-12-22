import Link from 'next/link'
import { cn } from '@/lib/utils'

// Bloco de tela: um bloco, uma função. Título de 20px e, se houver, um link discreto (ou botão) à direita.
export function Card({ title, href, linkLabel, action, children, className, bodyClassName }: {
  title?: string
  href?: string
  linkLabel?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  // padrão com respiro; use 'p-0' quando o conteúdo (lista) cuida do próprio espaço
  bodyClassName?: string
}) {
  return (
    <section className={cn('p-card', className)}>
      {title && (
        <div className="flex min-h-[58px] items-center justify-between gap-3 px-4 pt-2 lg:min-h-[66px] lg:px-6 lg:pt-3">
          <h2 className="text-xl font-semibold">{title}</h2>
          {action}
          {href && linkLabel && (
            <Link href={href} className="-mr-2 inline-flex min-h-[44px] items-center rounded-ctl px-2 text-base font-medium text-p-ink-2 transition-colors hover:text-p-ink">
              {linkLabel}
            </Link>
          )}
        </div>
      )}
      <div className={cn(bodyClassName ?? 'px-4 pb-5 pt-1 lg:px-6 lg:pb-6')}>{children}</div>
    </section>
  )
}
