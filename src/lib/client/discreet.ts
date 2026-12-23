'use client'

// Modo discreto: cobre os valores nas telas deste aparelho, para abrir o app perto de outras pessoas.
import { useSyncExternalStore } from 'react'
import { isCovered, setCovered } from '@/lib/domain/money'

const KEY = 'poupi-discreto'
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

function apply(on: boolean) {
  if (on === isCovered()) return
  setCovered(on)
  listeners.forEach((f) => f())
}

if (typeof window !== 'undefined') {
  // antes da primeira pintura: ligado, nenhum valor chega a aparecer
  setCovered(read())
  window.addEventListener('storage', (e) => (e.key === KEY || e.key === null) && apply(read()))
}

export function toggleDiscreet() {
  const on = !isCovered()
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    // sem armazenamento, vale até fechar
  }
  apply(on)
}

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

export const useDiscreet = () => useSyncExternalStore(subscribe, isCovered, () => false)
