'use client'

// Lembretes na tela: a lista, a hora que anda e o que dá para fazer com cada um.
import { useEffect, useState } from 'react'
import useSWR, { mutate } from 'swr'
import type { Reminder, ReminderInput } from '@/types/finance'
import { finish, resume, snooze, type ReminderState } from '@/lib/domain/reminders'
import { api } from './api'

const KEY = ['reminders']

// Anda de minuto em minuto, e na hora em que a pessoa volta para o app.
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer = 0
    const tick = () => {
      window.clearTimeout(timer)
      setNow(new Date())
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    }
    const visible = () => document.visibilityState === 'visible' && tick()
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  return now
}

export const useReminderList = () => useSWR<Reminder[], Error>(KEY, api.reminders.list)
export const reloadReminders = () => mutate<Reminder[]>(KEY)

// A tela muda na hora; se o servidor recusar, volta como estava.
async function change(r: Reminder, state: ReminderState, request: () => Promise<Reminder>): Promise<void> {
  const swap = (list: Reminder[] | undefined, x: Reminder) => (list ?? []).map((o) => (o.id === x.id ? x : o))
  await mutate<Reminder[]>(KEY, async (list) => swap(list, await request()), { optimisticData: (list) => swap(list, { ...r, ...state, hold: null }), rollbackOnError: true, revalidate: true })
}

// toque duplo: o segundo pegaria o próximo da repetição, que já está no lugar do primeiro
const DOUBLE_TAP_MS = 1500
const tapped = new Map<string, number>()
export async function finishReminder(r: Reminder): Promise<void> {
  if (Date.now() - (tapped.get(r.id) ?? 0) < DOUBLE_TAP_MS) return
  tapped.set(r.id, Date.now())
  await change(r, finish(r, r, new Date()), () => api.reminders.finish(r.id, r.due_at ?? r.next_at))
}
export const reopenReminder = (r: Reminder) => change(r, resume(r, r, new Date()), () => api.reminders.reopen(r.id))
export const snoozeReminder = (r: Reminder, until: Date) => change(r, snooze(r, until, new Date()), () => api.reminders.snooze(r.id, until.toISOString()))

export type ReminderFields = Omit<ReminderInput, 'note_id' | 'line'>

export async function createReminder(input: ReminderInput & { id: string }): Promise<Reminder> {
  const r = await api.reminders.create(input)
  await reloadReminders()
  return r
}
export async function updateReminder(id: string, input: ReminderFields): Promise<Reminder> {
  const r = await api.reminders.update(id, input)
  await reloadReminders()
  return r
}
export async function removeReminder(id: string): Promise<void> {
  await api.reminders.remove(id)
  await reloadReminders()
}
