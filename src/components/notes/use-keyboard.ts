'use client'

import { useEffect, useState } from 'react'

// Área visível no celular: com o teclado aberto o iPhone encolhe só a "janela visual", e um bloco fixo ficaria
// com o rodapé escondido atrás dele. Devolve a altura e o deslocamento para encaixar a nota no que sobra.
export function useVisibleArea(on: boolean): { height: number; top: number; keyboard: boolean } | null {
  const [area, setArea] = useState<{ height: number; top: number; keyboard: boolean } | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!on || !vv) return setArea(null)
    const read = () => {
      const next = { height: Math.round(vv.height), top: Math.round(vv.offsetTop), keyboard: window.innerHeight - vv.height > 120 }
      setArea((a) => (a && a.height === next.height && a.top === next.top && a.keyboard === next.keyboard ? a : next))
    }
    read()
    vv.addEventListener('resize', read)
    vv.addEventListener('scroll', read)
    return () => {
      vv.removeEventListener('resize', read)
      vv.removeEventListener('scroll', read)
    }
  }, [on])
  return area
}
