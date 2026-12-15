'use client'

// Tempo relativo em português ("há 3 horas") e data completa para o atributo `title`.
import { useEffect, useState } from 'react'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

function unit(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

// "agora", "há 5 minutos", "há 3 horas", "há 2 dias"
export function timeAgo(iso: string, now: number = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime())
  if (diff < MIN) return 'agora'
  if (diff < HOUR) return `há ${unit(Math.floor(diff / MIN), 'minuto', 'minutos')}`
  if (diff < DAY) return `há ${unit(Math.floor(diff / HOUR), 'hora', 'horas')}`
  if (diff < 60 * DAY) return `há ${unit(Math.floor(diff / DAY), 'dia', 'dias')}`
  return `há ${unit(Math.floor(diff / (30 * DAY)), 'mês', 'meses')}`
}

// "15/12/2026 às 14:32" (fuso de Brasília)
export function fullDateTime(iso: string): string {
  const d = new Date(iso)
  const day = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' })
  const hour = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
  return `${day} às ${hour}`
}

// "14:32"
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
}

// Relógio que anda a cada 30 s, para os "há X" não ficarem velhos na tela.
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
