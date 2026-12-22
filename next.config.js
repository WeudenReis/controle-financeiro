const path = require('path')

const dev = process.env.NODE_ENV !== 'production'
// Tempo real: só o projeto do Supabase deste app (https para publicar, wss para ouvir)
const supabase = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '')
const realtime = supabase ? `${supabase} ${supabase.replace(/^http/, 'ws')}` : ''

// O que o navegador pode carregar. De fora, só o widget da Pluggy (aberto quando o dono clica em
// conectar banco) e o tempo real. O Next usa script embutido na página, daí o 'unsafe-inline'.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://cdn.pluggy.ai${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://cdn.pluggy.ai",
  "font-src 'self' data:",
  `connect-src 'self' https://*.pluggy.ai ${realtime}`.trim(),
  'frame-src https://*.pluggy.ai',
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // versão publicada: o app aberto compara com a do servidor e se atualiza sozinho
  env: { NEXT_PUBLIC_BUILD: process.env.VERCEL_GIT_COMMIT_SHA || process.env.POUPI_BUILD || '' },
  // pasta de build configurável (o ambiente simulado roda ao lado do real com outra pasta)
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // PGlite é WASM: o Next não deve empacotá-lo, só carregá-lo do node_modules.
  // Yjs precisa ser um só por processo: empacotado, cada rota levaria uma cópia.
  serverExternalPackages: ['@electric-sql/pglite', 'yjs'],
  // fixa a raiz do projeto (silencia o aviso de múltiplos lockfiles no build)
  outputFileTracingRoot: path.join(__dirname),
  // o app não usa o otimizador de imagens; ligado, ele seria uma porta aberta sem sessão
  images: { unoptimized: true },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Robots-Tag', value: 'noindex' },
          { key: 'Content-Security-Policy', value: csp },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        ],
      },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ]
  },
}

module.exports = nextConfig
