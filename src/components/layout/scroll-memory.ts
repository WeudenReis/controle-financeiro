'use client'

// Cada tela lembra onde estava: ir para outra aba e voltar não obriga a rolar tudo de novo.
// Tocar na aba em que já se está volta ao topo, como nos apps do iPhone. Só na memória, por visita.
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

const positions = new Map<string, number>()
let restore = false

export function useScrollMemory() {
  const pathname = usePathname()
  const current = useRef(pathname)

  useLayoutEffect(() => {
    if (current.current === pathname) return
    current.current = pathname
    if (!restore) return
    restore = false
    window.scrollTo(0, positions.get(pathname) ?? 0)
  }, [pathname])

  useEffect(() => {
    // o endereço muda antes de a tela nova aparecer: guarda pela tela que está desenhada
    const save = () => positions.set(current.current, window.scrollY)
    window.addEventListener('scroll', save, { passive: true })
    return () => window.removeEventListener('scroll', save)
  }, [])
}

interface TabLink {
  href: string
  scroll: false
  onClick: (e: React.MouseEvent) => void
}

// Propriedades do <Link> das barras. Sem argumento devolve a função, para listas.
export function useTabLink(href: string): TabLink
export function useTabLink(): (href: string, after?: () => void) => TabLink
export function useTabLink(href?: string) {
  const pathname = usePathname()
  const make = useCallback(
    (to: string, after?: () => void): TabLink => ({
      href: to,
      scroll: false,
      onClick: (e) => {
        // abrir em outra aba não troca a tela daqui
        if (e.ctrlKey || e.metaKey || e.shiftKey) return
        if (to === pathname) window.scrollTo({ top: 0, behavior: 'smooth' })
        else restore = true
        after?.()
      },
    }),
    [pathname],
  )
  return href === undefined ? make : make(href)
}
