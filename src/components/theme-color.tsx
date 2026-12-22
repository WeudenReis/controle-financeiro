'use client'

import { useEffect } from 'react'
import { useTheme } from 'next-themes'
import { OPENING_EVENT } from './opening/opening'

// A barra do navegador (theme-color) segue o tema escolhido no app, não o do sistema.
const COLORS = { light: '#ffffff', dark: '#16261f' } as const

export function ThemeColor() {
  const { resolvedTheme } = useTheme()
  useEffect(() => {
    const color = resolvedTheme === 'dark' ? COLORS.dark : COLORS.light
    const paint = () => {
      let metas = Array.from(document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
      if (metas.length === 0) {
        const m = document.createElement('meta')
        m.name = 'theme-color'
        document.head.appendChild(m)
        metas = [m]
      }
      for (const m of metas) {
        m.content = color
        m.removeAttribute('media')
      }
    }
    // durante a abertura a barra fica da cor da cobertura
    if (!document.documentElement.hasAttribute('data-abrindo')) return paint()
    window.addEventListener(OPENING_EVENT, paint, { once: true })
    return () => window.removeEventListener(OPENING_EVENT, paint)
  }, [resolvedTheme])
  return null
}
