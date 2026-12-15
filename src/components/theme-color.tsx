'use client'

import { useEffect } from 'react'
import { useTheme } from 'next-themes'

// A barra do navegador (theme-color) segue o tema escolhido no app, não o do sistema.
const COLORS = { light: '#ffffff', dark: '#16261f' } as const

export function ThemeColor() {
  const { resolvedTheme } = useTheme()
  useEffect(() => {
    const color = resolvedTheme === 'dark' ? COLORS.dark : COLORS.light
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
  }, [resolvedTheme])
  return null
}
