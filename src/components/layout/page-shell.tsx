'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { ReactNode } from 'react'

interface Props {
  title: string
  subtitle?: string
  icon?: ReactNode
  backHref?: string
  action?: ReactNode
  children: ReactNode
}

// Casca editorial full-width das páginas internas (mesmo container da home).
export default function PageShell({ title, subtitle, backHref, action, children }: Props) {
  return (
    <div className="page-bg min-h-screen">
      <div className="w-full max-w-[1680px] mx-auto px-4 md:px-8 pt-7 pb-10">
        {/* Título da página */}
        <div className="flex items-end justify-between gap-4 mb-6">
          <div className="flex items-center gap-3 min-w-0">
            {backHref && (
              <Link
                href={backHref}
                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                style={{ background: 'var(--p-panel)', border: '1px solid var(--p-line2)', color: 'var(--p-ink2)' }}
              >
                <ArrowLeft size={18} />
              </Link>
            )}
            <div className="min-w-0">
              <h1 className="font-display text-[30px] md:text-[40px] leading-[1.05] truncate" style={{ color: 'var(--p-ink)' }}>
                {title}
              </h1>
              {subtitle && <p className="text-[13.5px] mt-0.5" style={{ color: 'var(--p-ink2)' }}>{subtitle}</p>}
            </div>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>

        {children}
      </div>
    </div>
  )
}
