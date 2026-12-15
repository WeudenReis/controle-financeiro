// Aviso de tempo real ("mudou, rev N"). Por enquanto vazio: outra tarefa preenche
// (SSE local em /api/events e Supabase Realtime em produção). O aviso nunca leva dado financeiro.
import type { RealtimeConfig } from '@/types/finance'

export async function notifyChange(rev: number): Promise<void> {
  void rev
}

// null = o navegador usa o canal local (SSE)
export function getRealtimeConfig(): RealtimeConfig | null {
  return null
}
