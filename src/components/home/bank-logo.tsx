'use client'

import { bankBrand } from '@/lib/bank-brands'

// Monograma da marca do banco (a "logo" 100% CSS do design base):
// quadrado arredondado com a cor da marca e as iniciais.
export default function BankLogo({ name, size = 40 }: { name: string; size?: number }) {
  const brand = bankBrand(name)
  return (
    <span
      className="inline-flex items-center justify-center shrink-0"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        background: brand.badgeBg,
        color: brand.badgeFg,
        fontWeight: 800,
        fontSize: size * (brand.initials.length > 1 ? 0.34 : 0.42),
        letterSpacing: brand.initials.length > 1 ? '-0.02em' : 0,
        lineHeight: 1,
      }}
    >
      {brand.initials}
    </span>
  )
}
