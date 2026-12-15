'use client'

import { useEffect } from 'react'

// Liga o service worker (só no app publicado: em desenvolvimento ele atrapalha o recarregamento).
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js').catch((err: unknown) => {
      console.error('Service worker não registrado:', err instanceof Error ? err.message : 'desconhecido')
    })
  }, [])
  return null
}
