import { NextResponse } from 'next/server'
import { deviceFromRequest, recordChange } from '@/lib/server/changes'
import { api, readBody } from '@/lib/server/http'
import { recurrenceSchema } from '@/lib/server/schemas'
import { setRecurrenceDecision } from '@/lib/server/repo/recurrences'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// { key, decision: 'sim' | 'nao' | null, label? }: null apaga a decisão do dono.
export const PUT = api(async (req, { db }) => {
  const input = await readBody(req, recurrenceSchema)
  const saved = await setRecurrenceDecision(db, input)
  const nome = input.label || input.key
  await recordChange(db, {
    action: saved ? 'definiu' : 'removeu',
    entity: 'recurrence',
    entity_id: input.key,
    summary: !saved
      ? `Decisão sobre a recorrência de ${nome} removida`
      : saved.decision === 'sim'
        ? `${nome} marcado como gasto recorrente`
        : `${nome} marcado como não recorrente`,
    device: deviceFromRequest(req),
  })
  return NextResponse.json(saved ?? { key: input.key, decision: null, label: null })
})
