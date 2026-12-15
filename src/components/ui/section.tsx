import Link from 'next/link'
import { cn } from '@/lib/utils'

// Bloco de tela: um bloco, uma função. Título de 20px e, se houver, um link discreto à direita.
export function Card({ title, href, linkLabel, children, className, bodyClassName }: {
  title?: string
  href?: string
  linkLabel?: string
  children: React.ReactNode
  className?: string
  // padrão com respiro; use 'p-0' quando o conteúdo (lista) cuida do próprio espaço
  bodyClassName?: string
}) {
  return (
    <section className={cn('p-card', className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-4 lg:px-5 lg:pt-5">
          <h2 className="text-xl font-semibold">{title}</h2>
          {href && linkLabel && (
            <Link href={href} className="-my-2.5 inline-flex min-h-[44px] items-center text-base font-medium text-p-ink underline underline-offset-4 decoration-p-field hover:decoration-p-ink">
              {linkLabel}
            </Link>
          )}
        </div>
      )}
      <div className={cn(bodyClassName ?? 'px-4 pb-4 pt-2 lg:px-5 lg:pb-5')}>{children}</div>
    </section>
  )
}
