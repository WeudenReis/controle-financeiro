'use client'

import { ReactNode } from 'react'
import Link from 'next/link'

// Estado "em breve" on-brand para telas ainda sem lógica (Pagamentos, A dois)
export default function ComingSoon({
  icon,
  title,
  description,
  bullets,
  cta,
}: {
  icon: ReactNode
  title: string
  description: string
  bullets?: string[]
  cta?: { href: string; label: string }
}) {
  return (
    <div className="glass-card grain relative overflow-hidden p-8 md:p-12 max-w-3xl">
      <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-6" style={{ background: 'var(--p-accent-soft)', color: 'var(--p-accent)' }}>
        {icon}
      </div>
      <span className="inline-block text-[11px] uppercase tracking-[0.16em] px-3 py-1 rounded-full mb-4" style={{ background: 'var(--p-accent-soft)', color: 'var(--p-accent)', fontWeight: 600 }}>
        Em breve
      </span>
      <h2 className="font-display text-[26px] md:text-[32px] leading-tight mb-3" style={{ color: 'var(--p-ink)' }}>{title}</h2>
      <p className="text-[15px] leading-relaxed max-w-xl" style={{ color: 'var(--p-ink2)' }}>{description}</p>

      {bullets && bullets.length > 0 && (
        <ul className="mt-6 space-y-2.5">
          {bullets.map((b, i) => (
            <li key={i} className="flex items-start gap-2.5 text-[14px]" style={{ color: 'var(--p-ink2)' }}>
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--p-accent)' }} />
              {b}
            </li>
          ))}
        </ul>
      )}

      {cta && (
        <Link href={cta.href} className="btn-secondary px-6 py-3 text-[14px] mt-8 inline-flex">{cta.label}</Link>
      )}
    </div>
  )
}
