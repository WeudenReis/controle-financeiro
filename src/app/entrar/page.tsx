'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Lock, Loader2, ArrowRight } from 'lucide-react'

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
      const wanted = searchParams.get('next') || ''
      window.location.href = wanted.startsWith('/') && !wanted.startsWith('//') ? wanted : '/dashboard'
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível entrar. Tente de novo.')
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className="glass-card grain relative overflow-hidden w-full max-w-sm p-8">
      <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-6" style={{ background: 'var(--p-accent-soft)', color: 'var(--p-accent)' }}>
        <Lock size={24} />
      </div>
      <h1 className="font-display text-[28px] leading-tight mb-1" style={{ color: 'var(--p-ink)' }}>Poupi</h1>
      <p className="text-[14px] mb-6" style={{ color: 'var(--p-ink2)' }}>Digite a senha para acessar suas finanças.</p>

      {faltaConfig && (
        <p className="text-[13px] mb-4 rounded-lg px-3 py-2" style={{ color: 'var(--p-neg)', background: 'var(--p-accent-soft)' }} role="alert">
          O acesso está bloqueado porque o servidor ainda não tem a senha e o segredo de sessão configurados (APP_PASSWORD e SESSION_SECRET).
        </p>
      )}

      <input
        type="password"
        value={password}
        onChange={e => setPassword(e.target.value)}
        placeholder="Senha"
        autoFocus
        className="input-base mb-3"
      />

      {error && <p className="text-[13px] mb-3" style={{ color: 'var(--p-neg)' }}>{error}</p>}

      <button type="submit" disabled={loading || !password || faltaConfig} className="btn-primary w-full py-3.5 text-[15px] justify-center">
        {loading ? <><Loader2 size={17} className="animate-spin" /> Entrando…</> : <>Entrar <ArrowRight size={17} /></>}
      </button>
    </form>
  )
}

export default function GatePage() {
  return (
    <div className="page-bg min-h-screen flex items-center justify-center p-4">
      <Suspense>
        <GateForm />
      </Suspense>
    </div>
  )
}
