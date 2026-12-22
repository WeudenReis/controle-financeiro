import { getRev } from '@/lib/server/changes'
import { api } from '@/lib/server/http'
import { getRealtimeConfig, subscribe, subscribeNotes } from '@/lib/server/realtime'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PING_MS = 25_000

// Canal local de tempo real (SSE). Manda "event: rev" com {"rev":N} ao conectar e a cada mudança.
// O aviso nunca leva dado financeiro: o navegador recarrega o snapshot por conta própria.
export const GET = api(async (req, { db }) => {
  // Publicado, o aviso vem pelo Supabase. Segurar uma função aberta por aba seria caro e inútil:
  // 204 manda o navegador parar de tentar, e a conferência de /api/rev a cada 30 s continua valendo.
  if (process.env.NODE_ENV === 'production' || getRealtimeConfig()) return new Response(null, { status: 204 })

  const encoder = new TextEncoder()
  let cleanup: () => void = () => {}

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false
      const send = (text: string) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          cleanup()
        }
      }
      const unsubscribe = subscribe(rev => send(`event: rev\ndata: ${JSON.stringify({ rev })}\n\n`))
      const unsubscribeNotes = subscribeNotes(n => send(`event: note\ndata: ${JSON.stringify(n)}\n\n`))
      const ping = setInterval(() => send(': ping\n\n'), PING_MS)
      cleanup = () => {
        if (closed) return
        closed = true
        clearInterval(ping)
        unsubscribe()
        unsubscribeNotes()
        try {
          controller.close()
        } catch {
          // já estava fechado
        }
      }
      req.signal.addEventListener('abort', cleanup, { once: true })
      if (req.signal.aborted) return cleanup()
      // instrui o navegador a reconectar em 3 s se a conexão cair
      send('retry: 3000\n\n')
      // assinou antes de ler: uma mudança no meio chega (no pior caso, repetida)
      send(`event: rev\ndata: ${JSON.stringify({ rev: await getRev(db) })}\n\n`)
    },
    cancel() {
      cleanup()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
})
