import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import type { Reminder } from '@/types/finance'
import { shownAt, whenText } from '@/lib/domain/reminders'
import { bearerIs } from '@/lib/server/access-code'
import { ringBills } from '@/lib/server/bill-notices'
import { announce } from '@/lib/server/changes'
import type { Db } from '@/lib/server/db/client'
import { appMeta } from '@/lib/server/db/schema'
import { api, jsonError, logText, siteOf } from '@/lib/server/http'
import { sendToAll } from '@/lib/server/push'
import { countDue, settle, takeDue } from '@/lib/server/repo/reminders'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

// por quanto tempo insiste com o serviço de notificação fora do ar
const RETRY_FOR_MS = 15 * 60_000
// se outro aparelho já recebeu, menos: ele recebe de novo a cada tentativa
const RETRY_SOME_MS = 3 * 60_000

// Quem chama é o próprio banco (pg_cron), de minuto em minuto e só quando há lembrete vencido ou é hora de olhar as contas. O segredo dele nasce e
// fica no banco. O CRON_SECRET também vale (é o do ambiente de prova).
async function allowed(req: Request, db: Db): Promise<boolean> {
  if (bearerIs(req, (process.env.CRON_SECRET || '').trim())) return true
  const [row] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, 'reminders_clock'))
  const token = (row?.value as { token?: unknown } | undefined)?.token
  return typeof token === 'string' && token.length >= 32 && bearerIs(req, token)
}

function notice(r: Reminder, site: string, badge: number | undefined) {
  const q = new URLSearchParams({ ...(r.note_id && { n: r.note_id }), lembrete: r.id })
  return {
    title: r.text,
    body: [whenText(shownAt(r)), r.note_title && r.note_title !== r.text ? `Nota: ${r.note_title}` : ''].filter(Boolean).join('\n'),
    url: `${site}/notes?${q}`,
    tag: r.id,
    // depois do próximo aviso, este já não serve
    ttl: Math.min(86_400, Math.max(60, r.ring_at ? Math.round((Date.parse(r.ring_at) - Date.now()) / 1000) : 86_400)),
    badge,
    data: { id: r.id, alarm: r.alarm },
  }
}

async function ringReminders(db: Db, site: string) {
  const due = await takeDue(db)
  if (due.length === 0) return { rung: 0, sent: 0 }
  // acessórios: se falharem, o aviso sai do mesmo jeito
  const badge = await countDue(db).catch(() => undefined)
  // as telas abertas mostram na hora, sem esperar a entrega nos aparelhos
  await announce(db).catch(() => undefined)
  const sent = await Promise.allSettled(
    due.map(async (rung) => {
      const r = rung.reminder
      const out = await sendToAll(db, notice(r, site, badge))
      const late = r.due_at ? Date.now() - Date.parse(r.due_at) : 0
      await settle(db, rung, out.failed > 0 && late < (out.sent > 0 ? RETRY_SOME_MS : RETRY_FOR_MS))
      return out.sent
    }),
  )
  return { rung: due.length, sent: sent.reduce((n, s) => n + (s.status === 'fulfilled' ? s.value : 0), 0) }
}

export const POST = api(async (req, { db }) => {
  if (!(await allowed(req, db))) return jsonError(401, 'Não autorizado.')
  const site = siteOf(req)
  // um não pode calar o outro
  const [reminders, bills] = await Promise.allSettled([ringReminders(db, site), ringBills(db, site)])
  if (bills.status === 'rejected') console.error('Avisos das contas:', logText(bills.reason))
  if (reminders.status === 'rejected') throw reminders.reason
  return NextResponse.json({ ...reminders.value, bills: bills.status === 'fulfilled' ? bills.value : 0 })
})
