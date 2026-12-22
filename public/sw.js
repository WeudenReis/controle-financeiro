// Service worker do Poupi.
// Regra principal: NENHUMA resposta de /api entra em cache (é dado financeiro).
// Guarda só o que é igual para todo mundo: arquivos estáticos do build, ícones e a tela "sem internet".
const VERSION = 'poupi-v1'
const OFFLINE = '/offline.html'
const PRECACHE = [OFFLINE, '/icons/icon-192.png', '/manifest.json']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  // Páginas: sempre da rede; sem internet, a tela de aviso.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)))
    return
  }

  // Arquivos do build têm nome único por versão: podem ficar guardados.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              event.waitUntil(caches.open(VERSION).then((c) => c.put(req, copy)))
            }
            return res
          }),
      ),
    )
  }
})

// ── Lembretes ──
// O servidor manda o formato "declarativo": no iPhone o próprio sistema mostra; aqui o service worker lê o mesmo JSON.
self.addEventListener('push', (event) => {
  let msg = {}
  try {
    msg = event.data.json()
  } catch {
    // aviso ilegível: ainda assim precisa aparecer algo, senão o navegador tira a permissão
  }
  const n = msg.notification || {}
  const data = { ...n.data, url: n.navigate }
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(n.title || 'Lembrete', {
        body: n.body,
        tag: n.tag,
        renotify: !!n.tag,
        lang: 'pt-BR',
        icon: '/icons/icon-192.png',
        // o despertador fica na tela até alguém responder
        requireInteraction: !!data.alarm,
        vibrate: data.alarm ? [400, 200, 400, 200, 400] : undefined,
        data,
        actions: data.id
          ? [
              { action: 'concluir', title: 'Concluir' },
              { action: 'adiar', title: 'Adiar 10 min' },
            ]
          : [],
      }),
      badge(msg.app_badge),
    ]),
  )
})

function badge(n) {
  if (typeof n !== 'number' || !self.navigator.setAppBadge) return undefined
  return self.navigator.setAppBadge(n).catch(() => undefined)
}

const send = (path, body) =>
  fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => {
    if (!r.ok) throw new Error(String(r.status))
  })

async function show(url) {
  const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (!open) return self.clients.openWindow(url)
  // a tela aberta troca de página sozinha, sem recarregar
  open.postMessage({ type: 'abrir', url })
  return open.focus()
}

self.addEventListener('notificationclick', (event) => {
  const { id, url } = event.notification.data || {}
  const path = `/api/reminders/${id}`
  event.notification.close()
  const act =
    event.action === 'concluir'
      ? send(`${path}/done?tocou=1`, {})
      : event.action === 'adiar'
        ? send(`${path}/snooze`, { until: new Date(Date.now() + 10 * 60_000).toISOString() })
        : Promise.reject()
  // sem ação, ou se ela falhou (sem internet, sessão vencida): abre o lembrete
  event.waitUntil(act.catch(() => show(url || '/notes')))
})

// o navegador trocou o endereço deste aparelho
self.addEventListener('pushsubscriptionchange', (event) => {
  const old = event.oldSubscription
  event.waitUntil(
    (async () => {
      const sub = event.newSubscription || (old && (await self.registration.pushManager.subscribe(old.options)))
      if (!sub) return
      const { endpoint, keys } = sub.toJSON()
      await send('/api/push', { endpoint, keys, old: old ? old.endpoint : undefined })
    })().catch(() => undefined),
  )
})
