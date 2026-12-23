'use client'

// Notificações neste aparelho: permissão, assinatura do navegador e o registro dela no servidor.
import useSWR, { mutate } from 'swr'
import type { BillNoticeSettings, PushDevice } from '@/types/finance'
import { api } from './api'

// install: iPhone fora do app da Tela de Início (só lá a Apple deixa); blocked: a pessoa negou a permissão
export type PushState = 'unsupported' | 'install' | 'blocked' | 'off' | 'on'

// id deste aparelho na lista do servidor; sem ele, as notificações estão desligadas aqui
const MINE = 'poupi-notificacao'
const KEY = ['push']

export const isIphone = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))
const installed = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

const mine = () => {
  try {
    return localStorage.getItem(MINE)
  } catch {
    return null
  }
}
function setMine(id: string | null) {
  try {
    if (id) localStorage.setItem(MINE, id)
    else localStorage.removeItem(MINE)
  } catch {
    // sem armazenamento: a tela pede para ligar de novo na próxima visita
  }
}

function support(): 'ok' | 'install' | 'unsupported' {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok'
  return isIphone() && !installed() ? 'install' : 'unsupported'
}

// ainda dá para pedir a permissão (a pessoa nunca respondeu)
export const canAskPush = () => support() === 'ok' && Notification.permission === 'default'

const to64 = (b: ArrayBuffer | null) => btoa(String.fromCharCode(...new Uint8Array(b ?? new ArrayBuffer(0)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
function from64(s: string): Uint8Array<ArrayBuffer> {
  const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

const worker = async () => (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'))

async function subscribe(key: string): Promise<{ sub: PushSubscription; old?: string }> {
  await worker()
  // só um service worker já ativo aceita a assinatura
  const { pushManager } = await navigator.serviceWorker.ready
  const before = await pushManager.getSubscription()
  if (before && to64(before.options.applicationServerKey) === key) return { sub: before }
  // assinatura de outra chave não recebe nada daqui
  await before?.unsubscribe()
  return { sub: await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: from64(key) }), old: before?.endpoint }
}

// já registrado nesta visita
let refreshed = false

async function register(key: string): Promise<PushDevice> {
  const { sub, old } = await subscribe(key)
  const { endpoint, keys } = sub.toJSON()
  const device = await api.push.save({ endpoint: endpoint!, keys: { p256dh: keys!.p256dh, auth: keys!.auth }, old })
  setMine(device.id)
  refreshed = true
  return device
}

// Chamar direto do toque: o navegador só mostra o pedido de permissão assim.
export async function enablePush(): Promise<PushState> {
  const can = support()
  if (can !== 'ok') return can
  const answer = await Notification.requestPermission()
  if (answer !== 'granted') return answer === 'denied' ? 'blocked' : 'off'
  await register((await api.push.get()).key)
  await mutate(KEY)
  return 'on'
}

export async function disablePush(): Promise<void> {
  setMine(null)
  const reg = support() === 'ok' ? await navigator.serviceWorker.getRegistration() : undefined
  const sub = await reg?.pushManager.getSubscription()
  if (sub) {
    await api.push.remove(sub.endpoint).catch(() => undefined) // já não estava na lista
    await sub.unsubscribe()
  }
  await mutate(KEY)
}

interface PushView {
  state: PushState
  devices: PushDevice[]
  mine: string | null
  bills: BillNoticeSettings
}

async function read(): Promise<PushView> {
  const can = support()
  let info = await api.push.get()
  const out = (state: PushState) => ({ state, devices: info.devices, mine: mine(), bills: info.bills })
  if (can !== 'ok') return out(can)
  if (Notification.permission === 'denied') return out('blocked')
  if (Notification.permission !== 'granted' || !mine()) return out('off')
  // fora da lista: foi desligado por outro aparelho, ou a senha mudou
  if (!info.devices.some((d) => d.id === mine())) return out('off')
  // uma vez por visita: o navegador pode ter trocado o endereço
  if (!refreshed) {
    await register(info.key)
    info = await api.push.get()
  }
  return out('on')
}

let saving: Promise<unknown> = Promise.resolve()
let choice = 0

export function usePush() {
  const { data, mutate: reload } = useSWR(KEY, read, { revalidateOnFocus: true })
  // a tela mostra a escolha na hora; as gravações vão em fila, e das que esperam só a última é mandada
  const saveBills = async (bills: BillNoticeSettings) => {
    const turn = ++choice
    const show = () => reload((v) => v && { ...v, bills }, { revalidate: false })
    void show()
    const mine = (saving = saving.catch(() => undefined).then(() => (turn === choice ? api.push.bills(bills) : undefined)))
    try {
      await mine
      if (turn === choice) await show()
    } catch (e) {
      await reload()
      throw e
    }
  }
  return { state: data?.state, devices: data?.devices ?? [], mine: data?.mine ?? null, bills: data?.bills ?? null, reload, saveBills }
}
