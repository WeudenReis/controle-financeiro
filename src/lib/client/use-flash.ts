'use client'

import { useEffect, useRef, useState } from 'react'

const FLASH_MS = 1600

// Ids que acabaram de aparecer na lista (chegaram de outro aparelho ou do servidor): realce de ~1,5 s.
// A primeira lista carregada não conta como novidade; ids provisórios (`tmp-`) são ignorados.
export function useFlashIds(ids: string[]): Set<string> {
  const seen = useRef<Set<string> | null>(null)
  const [flash, setFlash] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    if (ids.length === 0) return
    if (seen.current === null) {
      seen.current = new Set(ids)
      return
    }
    const fresh = ids.filter((id) => !seen.current!.has(id) && !id.startsWith('tmp-'))
    for (const id of ids) seen.current.add(id)
    if (fresh.length === 0) return
    setFlash(new Set(fresh))
    const t = window.setTimeout(() => setFlash(new Set()), FLASH_MS)
    return () => window.clearTimeout(t)
  }, [ids])

  return flash
}
