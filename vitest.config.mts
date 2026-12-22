import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // o tsconfig guarda o JSX para o Next; nos testes quem traduz é o Vite (o desenho do widget é JSX)
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 20000,
  },
})
