'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'

function GateForm() {
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const searchParams = useSearchParams()
  const faltaConfig = searchParams.get('aviso') === 'config'

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        throw new Error(d.error || 'Senha incorreta.')
      }
      // só caminho dentro do app (evita redirecionar para outro site)
      const target = new URL(searchParams.get('next') || '/dashboard', window.location.origin)
      window.location.href = target.origin === window.location.origin ? target.pathname + target.search : '/dashboard'
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível entrar. Tente de novo.')
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className="w-full max-w-[380px]">
      <h1 className="font-serif text-[48px] font-normal leading-none">Poupi</h1>
      <p className="mb-8 mt-3 text-lg text-p-ink-2">Digite a senha para ver suas finanças.</p>

      {faltaConfig && (
        <p className="mb-5 rounded-ctl border border-p-warn bg-p-surface px-3 py-2.5 text-base text-p-warn" role="alert">
          O acesso está bloqueado porque o servidor ainda não tem a senha e o segredo de sessão configurados (APP_PASSWORD e SESSION_SECRET).
        </p>
      )}

      <Field label="Senha" error={error}>
        {(p) => <Input {...p} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="current-password" />}
      </Field>

      <Button type="submit" size="lg" block loading={loading} disabled={!password || faltaConfig} className="mt-5">
        Entrar
      </Button>
    </form>
  )
}

export default function GatePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-p-bg px-6 py-10">
      <Suspense>
        <GateForm />
      </Suspense>
    </main>
  )
}
