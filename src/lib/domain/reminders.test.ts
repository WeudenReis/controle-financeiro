import { describe, expect, it } from 'vitest'
import type { Reminder, ReminderRule } from '@/types/finance'
import { ALARM_RINGS, begin, clockOf, finish, groupReminders, instant, nextAfter, repeatText, resume, ring, snooze, suggestions, whenText, type ReminderState } from './reminders'
import { isoToBRDate } from './dates'

const at = (day: string, time: string) => instant(day, time)
const rule = (day: string, time: string, extra: Partial<ReminderRule> = {}): ReminderRule => ({ at: at(day, time).toISOString(), every: null, unit: null, weekdays: [], from: null, to: null, until: null, ...extra })
const say = (d: Date | null) => d && `${isoToBRDate(d.toISOString())} ${clockOf(d.toISOString())}`
// os próximos n avisos a partir de um instante
function run(r: ReminderRule, from: Date, n: number): (string | null)[] {
  const out: (string | null)[] = []
  let t: Date | null = from
  for (let i = 0; i < n && t; i++) out.push(say((t = nextAfter(r, t))))
  return out
}

describe('quando toca', () => {
  it('uma vez só', () => {
    const r = rule('2026-12-23', '09:00')
    expect(run(r, at('2026-12-22', '10:00'), 3)).toEqual(['2026-12-23 09:00', null])
    expect(nextAfter(r, at('2026-12-23', '09:00'))).toBeNull()
  })

  it('perto da meia-noite o dia é o de Brasília', () => {
    expect(run(rule('2026-12-31', '23:30', { every: 1, unit: 'day' }), at('2026-12-31', '23:30'), 2)).toEqual(['2027-01-01 23:30', '2027-01-02 23:30'])
    expect(run(rule('2026-12-22', '00:00', { every: 1, unit: 'week', weekdays: [2] }), at('2026-12-22', '00:00'), 1)).toEqual(['2026-12-29 00:00'])
  })

  it('de tempos em tempos, só dentro do horário', () => {
    const agua = rule('2026-12-22', '14:10', { every: 2, unit: 'hour', from: '08:00', to: '22:00' })
    expect(run(agua, at('2026-12-22', '14:10'), 5)).toEqual(['2026-12-22 16:10', '2026-12-22 18:10', '2026-12-22 20:10', '2026-12-23 08:10', '2026-12-23 10:10'])
    // janela que atravessa a noite
    const plantao = rule('2026-12-22', '22:00', { every: 90, unit: 'minute', from: '22:00', to: '02:00' })
    expect(run(plantao, at('2026-12-22', '22:00'), 3)).toEqual(['2026-12-22 23:30', '2026-12-23 01:00', '2026-12-23 22:00'])
    // sem janela, vai a noite inteira
    expect(run(rule('2026-12-22', '23:00', { every: 45, unit: 'minute' }), at('2026-12-22', '23:00'), 2)).toEqual(['2026-12-22 23:45', '2026-12-23 00:30'])
    // passo que nunca cai na janela não trava
    expect(nextAfter(rule('2026-12-22', '12:00', { every: 24, unit: 'hour', from: '08:00', to: '09:00' }), at('2026-12-22', '12:00'))).toBeNull()
  })

  it('dias e semanas', () => {
    expect(run(rule('2026-12-22', '08:00', { every: 3, unit: 'day' }), at('2026-12-26', '08:00'), 2)).toEqual(['2026-12-28 08:00', '2026-12-31 08:00'])
    const uteis = rule('2026-12-22', '07:00', { every: 1, unit: 'week', weekdays: [1, 2, 3, 4, 5] })
    expect(run(uteis, at('2026-12-24', '12:00'), 3)).toEqual(['2026-12-25 07:00', '2026-12-28 07:00', '2026-12-29 07:00'])
    // semana sim, semana não: segunda e domingo da mesma semana
    const alternada = rule('2026-12-21', '10:00', { every: 2, unit: 'week', weekdays: [1, 0] })
    expect(run(alternada, at('2026-12-20', '10:00'), 4)).toEqual(['2026-12-21 10:00', '2026-12-27 10:00', '2027-01-04 10:00', '2027-01-10 10:00'])
    // começa numa terça, mas só vale às quintas
    expect(run(rule('2026-12-22', '10:00', { every: 1, unit: 'week', weekdays: [4] }), at('2026-12-01', '10:00'), 1)).toEqual(['2026-12-24 10:00'])
  })

  it('mês curto usa o último dia, e o dia 31 volta depois', () => {
    const r = rule('2026-12-31', '09:00', { every: 1, unit: 'month' })
    expect(run(r, at('2026-12-31', '09:00'), 3)).toEqual(['2027-01-31 09:00', '2027-02-28 09:00', '2027-03-31 09:00'])
    expect(run(rule('2028-02-29', '09:00', { every: 1, unit: 'year' }), at('2028-03-01', '09:00'), 2)).toEqual(['2029-02-28 09:00', '2030-02-28 09:00'])
    expect(run(rule('2026-01-05', '09:00', { every: 3, unit: 'month' }), at('2026-12-22', '09:00'), 1)).toEqual(['2027-01-05 09:00'])
  })

  it('para no dia escolhido', () => {
    expect(run(rule('2026-12-22', '09:00', { every: 1, unit: 'day', until: '2026-12-23' }), at('2026-12-22', '09:00'), 3)).toEqual(['2026-12-23 09:00', null])
  })

  it('sempre depois do instante pedido, e nunca pula um', () => {
    const units = ['minute', 'hour', 'day', 'week', 'month', 'year'] as const
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let i = 0; i < 600; i++) {
      const unit = units[rnd(6)]
      const r = rule(`2026-${String(1 + rnd(12)).padStart(2, '0')}-${String(1 + rnd(28)).padStart(2, '0')}`, `${String(rnd(24)).padStart(2, '0')}:${String(rnd(60)).padStart(2, '0')}`, {
        every: unit === 'minute' ? 5 + rnd(200) : 1 + rnd(5),
        unit,
        weekdays: unit === 'week' ? [rnd(7), rnd(7)].filter((d, k, a) => a.indexOf(d) === k) : [],
      })
      const from = new Date(Date.parse(r.at) + rnd(400) * 86_400_000 + rnd(86_400_000))
      const a = nextAfter(r, from)!
      expect(a.getTime()).toBeGreaterThan(from.getTime())
      // perguntar de qualquer instante entre os dois dá a mesma resposta
      const between = new Date(from.getTime() + Math.floor((a.getTime() - from.getTime()) * (rnd(100) / 100)))
      expect(nextAfter(r, between)!.getTime()).toBe(a.getTime())
      expect(nextAfter(r, new Date(a.getTime() - 1))!.getTime()).toBe(a.getTime())
    }
  })
})

describe('andamento', () => {
  const now = at('2026-12-22', '09:00')
  const min = (n: number) => new Date(now.getTime() + n * 60_000)
  const kind = (r: ReminderRule, extra = {}) => ({ ...r, alarm: false, insist: null, ...extra })
  const start = (r: ReminderRule, t = now) => begin(r, t) as ReminderState

  it('uma vez: toca, espera concluir, conclui', () => {
    const r = kind(rule('2026-12-22', '09:00'))
    const s = ring(r, start(r), now)
    expect(s).toMatchObject({ next_at: null, due_at: now.toISOString(), ring_at: null, rings: 1 })
    expect(finish(r, s, min(5))).toEqual({ next_at: null, due_at: null, ring_at: null, done_at: min(5).toISOString(), rings: 0 })
    // adiado e concluído: reabrir antes da hora adiada ainda toca nela
    const adiado = finish(r, snooze(s, min(30), min(1)), min(5))
    expect(resume(r, adiado, min(6))).toMatchObject({ ring_at: min(30).toISOString(), done_at: null })
    expect(resume(r, adiado, min(40))).toMatchObject({ ring_at: null, done_at: null })
  })

  it('horário que já passou só vale para quem repete', () => {
    expect(begin(rule('2026-12-22', '08:00'), now)).toBeNull()
    // o minuto que está correndo ainda toca
    expect(begin(rule('2026-12-22', '09:00'), new Date(now.getTime() + 30_000))?.ring_at).toBe(now.toISOString())
    expect(say(new Date(start(rule('2026-12-20', '08:00', { every: 1, unit: 'day' })).next_at!))).toBe('2026-12-23 08:00')
  })

  it('insiste até concluir, e a repetição continua', () => {
    const r = kind(rule('2026-12-22', '09:00', { every: 1, unit: 'day' }), { insist: 10 })
    let s = ring(r, start(r), new Date(now.getTime() + 3000))
    expect(s.ring_at).toBe(min(10).toISOString())
    s = ring(r, s, min(10))
    expect(s).toMatchObject({ rings: 2, due_at: now.toISOString(), ring_at: min(20).toISOString() })
    s = finish(r, s, min(12))
    expect(s).toMatchObject({ due_at: null, done_at: null, rings: 0 })
    expect(say(new Date(s.ring_at!))).toBe('2026-12-23 09:00')
  })

  it('despertador toca de minuto em minuto e desiste depois', () => {
    const r = kind(rule('2026-12-22', '09:00'), { alarm: true })
    let s = start(r)
    let n = 0
    for (let t = 0; t < 30 && s.ring_at; t++) if (Date.parse(s.ring_at) <= min(t).getTime()) [s, n] = [ring(r, s, min(t)), n + 1]
    expect(n).toBe(ALARM_RINGS)
    // parou de tocar, mas segue esperando ser concluído
    expect(s.due_at).toBe(now.toISOString())
  })

  it('adiar não perde a próxima da repetição', () => {
    const r = kind(rule('2026-12-22', '09:00', { every: 1, unit: 'hour' }))
    const s = ring(r, start(r), now)
    expect(snooze(s, min(10), min(1)).ring_at).toBe(min(10).toISOString())
    expect(snooze(s, min(600), min(1)).ring_at).toBe(min(60).toISOString())
    const depois = ring(r, snooze(s, min(10), min(1)), min(10))
    expect(depois).toMatchObject({ due_at: now.toISOString(), ring_at: min(60).toISOString() })
  })

  it('concluir antes da hora pula só a próxima', () => {
    const r = rule('2026-12-23', '09:00', { every: 1, unit: 'day' })
    expect(say(new Date(finish(r, start(r), now).ring_at!))).toBe('2026-12-24 09:00')
  })

  it('servidor parado por dias: toca uma vez e segue do próximo', () => {
    const r = kind(rule('2026-12-22', '09:00', { every: 1, unit: 'hour' }))
    const s = ring(r, start(r), at('2026-12-25', '10:30'))
    expect(say(new Date(s.next_at!))).toBe('2026-12-25 11:00')
  })

  it('linha que volta: o futuro segue marcado, o passado fica atrasado sem tocar', () => {
    const futuro = rule('2026-12-23', '09:00')
    expect(resume(futuro, start(futuro), now).ring_at).toBe(futuro.at)
    expect(resume(futuro, finish(futuro, start(futuro), now), min(1))).toMatchObject({ ring_at: futuro.at, done_at: null })
    const passado = rule('2026-12-22', '09:00')
    expect(resume(passado, start(passado), min(60))).toMatchObject({ due_at: passado.at, ring_at: null, next_at: null })
    const diario = rule('2026-12-22', '09:00', { every: 1, unit: 'day' })
    expect(say(new Date(resume(diario, start(diario), min(60)).ring_at!))).toBe('2026-12-23 09:00')
    // repetição que já acabou: volta como atrasada, não some no limbo
    const acabou = rule('2026-12-22', '09:00', { every: 1, unit: 'day', until: '2026-12-22' })
    const fim = finish(acabou, ring(kind(acabou), start(acabou), now), min(5))
    expect(fim.done_at).toBe(min(5).toISOString())
    expect(resume(acabou, fim, min(10))).toMatchObject({ next_at: null, due_at: min(5).toISOString(), ring_at: null, done_at: null })
  })
})

describe('texto e lista', () => {
  it('repetição por extenso', () => {
    const d = (extra: Partial<ReminderRule>) => repeatText(rule('2026-12-22', '09:00', extra))
    expect([
      d({}),
      d({ every: 30, unit: 'minute' }),
      d({ every: 1, unit: 'hour' }),
      d({ every: 2, unit: 'hour', from: '08:00', to: '22:00' }),
      d({ every: 1, unit: 'day' }),
      d({ every: 1, unit: 'week' }),
      d({ every: 1, unit: 'week', weekdays: [0, 6] }),
      d({ every: 1, unit: 'week', weekdays: [5, 1, 2, 3, 4] }),
      d({ every: 2, unit: 'week', weekdays: [3, 1] }),
      d({ every: 1, unit: 'month' }),
      d({ every: 1, unit: 'year', until: '2030-12-31' }),
    ]).toEqual(['', 'A cada 30 minutos', 'A cada hora', 'A cada 2 horas, das 08:00 às 22:00', 'Todo dia', 'Toda terça', 'Todo sábado e domingo', 'Dias úteis', 'A cada 2 semanas, segunda e quarta', 'Todo mês, dia 22', 'Todo ano, em 22 de dezembro, até 31/12/2030'])
  })

  it('dia por extenso', () => {
    const now = at('2026-12-22', '21:30')
    const t = (day: string) => whenText(at(day, '09:00').toISOString(), now)
    expect([t('2026-12-22'), t('2026-12-23'), t('2026-12-21'), t('2026-12-25'), t('2026-12-30'), t('2027-01-05')]).toEqual(['Hoje, 09:00', 'Amanhã, 09:00', 'Ontem, 09:00', 'Sexta, 09:00', '30 de dezembro, 09:00', '5 de janeiro de 2027, 09:00'])
  })

  it('sugestões nunca caem no passado', () => {
    for (const time of ['00:05', '08:59', '18:29', '18:31', '23:58']) {
      const now = at('2026-12-27', time)
      const s = suggestions(now)
      expect(s.every((x) => x.at > now)).toBe(true)
      expect(new Set(s.map((x) => x.at.getTime())).size).toBe(s.length)
    }
    // domingo: "amanhã" já é segunda
    expect(suggestions(at('2026-12-27', '10:00')).map((s) => s.label)).toEqual(['Em 1 hora', 'Hoje à noite', 'Amanhã cedo'])
  })

  it('separa o que tocou, o que vem e o que acabou; linha apagada some', () => {
    const now = at('2026-12-22', '12:00')
    const mk = (id: string, day: string, extra: Partial<Reminder> = {}): Reminder => ({ ...rule(day, '15:00'), id, text: id, note_id: null, line: false, alarm: false, insist: null, next_at: at(day, '15:00').toISOString(), due_at: null, ring_at: at(day, '15:00').toISOString(), done_at: null, rings: 0, hold: null, note_title: null, ...extra })
    const g = groupReminders([mk('d', '2026-12-30'), mk('b', '2026-12-22'), mk('a', '2026-12-22', { due_at: at('2026-12-22', '11:00').toISOString() }), mk('c', '2026-12-23'), mk('e', '2026-12-22', { hold: 'done' }), mk('f', '2026-12-22', { hold: 'gone' })], now)
    expect(g.map((x) => [x.group, x.items.map((i) => i.id).join()])).toEqual([['late', 'a'], ['today', 'b'], ['tomorrow', 'c'], ['later', 'd'], ['done', 'e']])
  })
})
