'use client'

import { useEffect, useRef } from 'react'
import { getLocalBanks, upsertLocalBank } from '@/lib/local-data'
import { syncAllBanks } from '@/lib/sync-banks'

// Intervalo de auto-sincronização enquanto o app está aberto.
const SYNC_INTERVAL_MS = 60 * 1000

// Semeia os bancos já conectados (PLUGGY_ITEM_IDS no .env) para que apareçam em
// QUALQUER página/navegador, sem depender de visitar Configurações.
async function seedBanks(): Promise<void> {
  try {
    const res = await fetch('/api/open-finance/preconfigured')
    if (!res.ok) return
    const data = await res.json()
    for (const item of data.items || []) {
      if (!item.itemId) continue
      // Sempre reafirma o nome REAL da config (corrige entradas antigas salvas
      // como "MeuPluggy", que faziam os cartões perderem a cor da marca).
      upsertLocalBank({ itemId: item.itemId, name: item.name, status: 'ok' })
    }
  } catch {
    // silencioso
  }
}

// Componente invisível montado no AppLayout: sincroniza os bancos automaticamente
// ao abrir o app e em intervalos, sem o usuário precisar apertar "Sincronizar".
export default function BankAutoSync() {
  const running = useRef(false)

  useEffect(() => {
    let cancelled = false

    async function run(refresh: boolean) {
      if (running.current || cancelled) return
      running.current = true
      try {
        await seedBanks() // garante que os bancos configurados apareçam em qualquer página
        if (getLocalBanks().length === 0) return
        // no load inicial pede dados frescos (refresh); nos ticks seguintes, leitura normal
        await syncAllBanks({ refresh })
      } catch {
        // silencioso: auto-sync não deve incomodar o usuário com erros
      } finally {
        running.current = false
      }
    }

    // Ao abrir o app: refresh=true (pede dados frescos ao banco — o mais atual possível).
    // Nos ticks/foco: refresh=false (releitura leve; Open Finance atualiza no banco ~1x/dia,
    // então forçar refresh de minuto em minuto só bateria no limite da API sem ganho).
    run(true)
    const onFocus = () => run(false)
    window.addEventListener('focus', onFocus)

    const timer = setInterval(() => run(false), SYNC_INTERVAL_MS)

    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  return null
}
