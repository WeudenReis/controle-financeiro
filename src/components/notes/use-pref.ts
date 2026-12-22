'use client'

import { useState } from 'react'

// Preferência de tela guardada neste aparelho (só depois de montar: o servidor não a conhece).
export function usePref<T extends string>(key: string, start: T, known: readonly T[]): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const v = localStorage.getItem(`poupi-notas-${key}`) as T | null
      return v !== null && known.includes(v) ? v : start
    } catch {
      return start
    }
  })
  return [
    value,
    (v) => {
      setValue(v)
      try {
        localStorage.setItem(`poupi-notas-${key}`, v)
      } catch {
        // sem armazenamento: vale só nesta visita
      }
    },
  ]
}
