'use client'

// Com o app aberto, busca os bancos sozinho: logo depois de cada leitura da Pluggy e quando a última
// importação passou de 6 h. O servidor decide de novo e recusa o que for cedo demais.
import { useEffect, useRef } from 'react'
import { mutate } from 'swr'
import { isReadDue, READ_RETRY_MS } from '@/lib/domain/bank-reads'
import { api } from './api'
import { SNAPSHOT_KEY, useSnapshot } from './use-snapshot'

const CHECK_MS = 60_000
const STALE_MS = 6 * 60 * 60 * 1000

export function useBankSync() {
  const { data } = useSnapshot()
  const ref = useRef(data)
  ref.current = data
  const lastTry = useRef(0)
  const ready = !!data

  useEffect(() => {
    if (!ready) return
    async function check() {
      const s = ref.current
      const now = Date.now()
      if (!s || !s.pluggy_configured || s.banks.length === 0) return
      if (document.visibilityState !== 'visible' || !navigator.onLine || now - lastTry.current < READ_RETRY_MS) return
      const stale = !s.last_sync_at || now - Date.parse(s.last_sync_at) > STALE_MS
      if (!stale && !s.banks.some((b) => isReadDue(b.next_read_at, now))) return
      lastTry.current = now
      try {
        await api.openFinance.sync()
        // mesmo sem lançamento novo a hora da próxima leitura muda
        await mutate(SNAPSHOT_KEY)
      } catch {
        // busca de fundo: sem aviso; a próxima tentativa vem em 10 min e o estado do banco aparece em Contas
      }
    }
    const run = () => void check()
    run()
    const timer = window.setInterval(run, CHECK_MS)
    document.addEventListener('visibilitychange', run)
    window.addEventListener('online', run)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', run)
      window.removeEventListener('online', run)
    }
  }, [ready])
}
