'use client'

import { useEffect, useState } from 'react'

// true quando a consulta de mídia vale (ex.: '(max-width: 1023px)'). Só roda depois que os dados chegaram.
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const f = () => setOn(mq.matches)
    f()
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [query])
  return on
}
