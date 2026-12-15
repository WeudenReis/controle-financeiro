const path = require('path')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // pasta de build configurável (o ambiente simulado roda ao lado do real com outra pasta)
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // PGlite é WASM: o Next não deve empacotá-lo, só carregá-lo do node_modules
  serverExternalPackages: ['@electric-sql/pglite'],
  // fixa a raiz do projeto (silencia o aviso de múltiplos lockfiles no build)
  outputFileTracingRoot: path.join(__dirname),
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.supabase.co' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'cdn.pluggy.ai' },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Robots-Tag', value: 'noindex' },
        ],
      },
    ]
  },
}

module.exports = nextConfig
