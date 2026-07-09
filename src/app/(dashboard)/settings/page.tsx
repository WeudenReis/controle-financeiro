'use client'

import { useState, useEffect } from 'react'
import { getLocalProfile, getLocalUser, isLocalMode, saveLocalProfile } from '@/lib/local-data'
import { createClient } from '@/lib/supabase/client'
import { ArrowLeft, Save, Users, User, DollarSign, Mail, CheckCircle2, AlertCircle, Loader2, X, Shield, Eye, EyeOff, Crown } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import ConnectBank from '@/components/open-finance/connect-bank'

function Alert({ type, msg, onClose }: { type: 'success' | 'error'; msg: string; onClose?: () => void }) {
  return (
    <div className={`flex items-start gap-2.5 px-4 py-3 rounded-xl text-sm border ${
      type === 'success'
        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
        : 'bg-destructive/10 border-destructive/20 text-destructive'
    }`}>
      {type === 'success' ? <CheckCircle2 size={15} className="mt-0.5 flex-shrink-0" /> : <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />}
      <span className="flex-1">{msg}</span>
      {onClose && <button onClick={onClose}><X size={13} className="opacity-60 hover:opacity-100" /></button>}
    </div>
  )
}

export default function SettingsPage() {
  const router = useRouter()
  const [fullName, setFullName]         = useState('')
  const [monthlyIncome, setMonthlyIncome] = useState('')
  const [partnerEmail, setPartnerEmail] = useState('')
  const [userEmail, setUserEmail]       = useState('')
  const [userId, setUserId]             = useState('')
  const [userRole, setUserRole]         = useState('user')
  const [isShared, setIsShared]         = useState(false)
  const [partnerName, setPartnerName]   = useState('')
  const [showIncome, setShowIncome]     = useState(false)

  // Admins can manage roles
  const [allUsers, setAllUsers]         = useState<any[]>([])

  const [saveLoading, setSaveLoading]   = useState(false)
  const [saveAlert, setSaveAlert]       = useState<{type:'success'|'error';msg:string}|null>(null)
  const [shareLoading, setShareLoading] = useState(false)
  const [shareAlert, setShareAlert]     = useState<{type:'success'|'error';msg:string}|null>(null)
  const [roleAlert, setRoleAlert]       = useState<{type:'success'|'error';msg:string}|null>(null)

  useEffect(() => {
    async function load() {
      if (isLocalMode) {
        const user = getLocalUser()
        const profile = getLocalProfile()
        setUserEmail(user.email || 'local@localhost')
        setUserId(user.id || 'local-user')
        setFullName(profile.full_name || '')
        setMonthlyIncome(profile.monthly_income != null ? String(profile.monthly_income) : '')
        setUserRole(profile.role || 'admin')
        setIsShared(false)
        setPartnerName('')
        setAllUsers([])
        return
      }

      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/'); return }
      setUserEmail(user.email || '')
      setUserId(user.id)

      const { data: p } = await supabase.from('profiles').select('*').eq('id', user.id).single()
      if (p) {
        setFullName(p.full_name || '')
        setMonthlyIncome(p.monthly_income != null ? String(p.monthly_income) : '')
        setUserRole(p.role || 'user')
        if (p.group_id) {
          setIsShared(true)
          // Busca parceiro(s)
          const { data: members } = await supabase
            .from('profiles').select('full_name, email').eq('group_id', p.group_id)
          if (members) {
            const others = members.filter(m => m.email !== user.email)
            if (others.length > 0) setPartnerName(others[0].full_name || others[0].email || '')
          }
        }

        // Se admin, carrega todos os usuários
        if (p.role === 'admin') {
          const { data: users } = await supabase
            .from('profiles').select('id, full_name, email, role, monthly_income')
          if (users) setAllUsers(users)
        }
      }
    }
    load()
  }, [])

  async function handleSave() {
    const income = parseFloat(monthlyIncome.replace(',', '.'))
    if (!fullName.trim()) return setSaveAlert({ type: 'error', msg: 'Informe seu nome.' })
    if (isNaN(income) || income < 0) return setSaveAlert({ type: 'error', msg: 'Renda inválida.' })

    setSaveLoading(true); setSaveAlert(null)
    try {
      if (isLocalMode) {
        saveLocalProfile({
          id: userId || 'local-user',
          email: userEmail || 'local@localhost',
          full_name: fullName.trim(),
          monthly_income: income,
          role: userRole || 'admin',
        })
        setSaveAlert({ type: 'success', msg: '✅ Perfil salvo no modo local!' })
        setTimeout(() => router.refresh(), 800)
        return
      }

      const supabase = createClient()
      const { error } = await supabase
        .from('profiles')
        .upsert({ id: userId, full_name: fullName.trim(), monthly_income: income }, { onConflict: 'id' })
      if (error) throw error
      setSaveAlert({ type: 'success', msg: '✅ Perfil salvo! Atualizando dashboard...' })
      setTimeout(() => router.refresh(), 1500)
    } catch (e: any) {
      setSaveAlert({ type: 'error', msg: e.message || 'Erro ao salvar.' })
    } finally { setSaveLoading(false) }
  }

  async function handleShare() {
    const email = partnerEmail.trim().toLowerCase()
    if (!email || !email.includes('@')) return setShareAlert({ type: 'error', msg: 'E-mail inválido.' })
    if (email === userEmail.toLowerCase()) return setShareAlert({ type: 'error', msg: 'Você não pode compartilhar consigo mesmo.' })

    setShareLoading(true); setShareAlert(null)
    try {
      if (isLocalMode) {
        setShareAlert({ type: 'error', msg: 'Compartilhamento com parceiro está desativado no modo local.' })
        return
      }

      const supabase = createClient()
      // Usa RPC SECURITY DEFINER que bypassa RLS para criar grupo + vincular membros
      const { data, error } = await supabase.rpc('share_with_partner', {
        owner_id: userId,
        partner_email: email,
      })
      if (error) throw error
      if (data?.error) throw new Error(data.error)

      setIsShared(true)
      setPartnerName(data?.partner_name || email)
      setPartnerEmail('')
      setShareAlert({ type: 'success', msg: `✅ Conectado com ${data?.partner_name || email}!` })
    } catch (e: any) {
      setShareAlert({ type: 'error', msg: e.message || 'Erro ao compartilhar.' })
    } finally { setShareLoading(false) }
  }

  async function handleRoleChange(targetId: string, newRole: string) {
    if (isLocalMode) {
      setRoleAlert({ type: 'error', msg: 'Gestão de papéis indisponível no modo local.' })
      return
    }

    const supabase = createClient()
    const { error } = await supabase.from('profiles').update({ role: newRole }).eq('id', targetId)
    if (error) { setRoleAlert({ type: 'error', msg: error.message }); return }
    setAllUsers(u => u.map(x => x.id === targetId ? { ...x, role: newRole } : x))
    setRoleAlert({ type: 'success', msg: '✅ Função atualizada!' })
  }

  return (
    <div className="page-bg min-h-screen pb-28 md:pb-10">
      <main className="w-full max-w-[1680px] mx-auto px-4 md:px-8 pt-6 md:pt-8">

        {/* Header editorial (no fluxo — a top bar global já é fixa) */}
        <div className="flex items-start gap-4 mb-7 md:mb-9">
          <Link
            href="/dashboard"
            aria-label="Voltar ao dashboard"
            className="mt-1 flex items-center justify-center w-10 h-10 rounded-full transition hover:brightness-110 flex-shrink-0"
            style={{ background: 'var(--p-panel)', border: '1px solid var(--p-line2)', color: 'var(--p-ink2)' }}
          >
            <ArrowLeft size={17} />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-[30px] md:text-[40px] leading-tight" style={{ color: 'var(--p-ink)' }}>
              Configurações
            </h1>
            <p className="text-sm mt-0.5 truncate" style={{ color: 'var(--p-ink2)' }}>{userEmail}</p>
          </div>
          {!isLocalMode && userRole === 'admin' && (
            <span
              className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full flex-shrink-0"
              style={{ background: 'var(--p-accent-soft)', color: 'var(--p-accent)', border: '1px solid var(--p-line2)' }}
            >
              <Crown size={12} /> Admin
            </span>
          )}
        </div>

        {/* Grid de seções — preenche a largura */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">

          {/* Perfil */}
          <div className="glass-card p-5 md:p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'var(--p-accent-soft)' }}>
                <User size={15} style={{ color: 'var(--p-accent)' }} />
              </div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--p-ink2)' }}>Meu Perfil</h2>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] mb-1.5" style={{ color: 'var(--p-ink2)' }}>Nome completo</label>
              <div className="flex items-center gap-2.5 px-3 py-3 rounded-xl border-2 border-[var(--p-line)] bg-[var(--p-card2)] focus-within:border-[var(--p-accent)] focus-within:ring-2 focus-within:ring-[var(--p-accent-soft)] transition">
                <User size={15} className="flex-shrink-0" style={{ color: 'var(--p-muted)' }} />
                <input
                  type="text"
                  placeholder="Seu nome"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  className="flex-1 bg-transparent outline-none text-sm placeholder:text-[var(--p-muted)]"
                  style={{ color: 'var(--p-ink)' }}
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] mb-1.5" style={{ color: 'var(--p-ink2)' }}>Renda mensal (R$)</label>
              <div className="flex items-center gap-2.5 px-3 py-3 rounded-xl border-2 border-[var(--p-line)] bg-[var(--p-card2)] focus-within:border-[var(--p-accent)] focus-within:ring-2 focus-within:ring-[var(--p-accent-soft)] transition">
                <DollarSign size={15} className="flex-shrink-0" style={{ color: 'var(--p-muted)' }} />
                <input
                  type={showIncome ? 'text' : 'password'}
                  placeholder="Ex: 3500"
                  value={monthlyIncome}
                  onChange={e => { const v = e.target.value; if(v===''||/^\d*[,.]?\d{0,2}$/.test(v)) setMonthlyIncome(v) }}
                  inputMode="decimal"
                  className="flex-1 bg-transparent outline-none text-sm placeholder:text-[var(--p-muted)]"
                  style={{ color: 'var(--p-ink)' }}
                />
                <button onClick={() => setShowIncome(v => !v)} className="transition hover:text-[var(--p-ink)]" style={{ color: 'var(--p-muted)' }}>
                  {showIncome ? <EyeOff size={14}/> : <Eye size={14}/>}
                </button>
              </div>
              <p className="text-[11px] mt-1.5 ml-1" style={{ color: 'var(--p-muted)' }}>Essa renda aparece no dashboard como base de comparação com suas despesas.</p>
            </div>

            {saveAlert && <Alert type={saveAlert.type} msg={saveAlert.msg} onClose={() => setSaveAlert(null)} />}

            <button onClick={handleSave} disabled={saveLoading} className="btn-primary w-full justify-center">
              {saveLoading ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {saveLoading ? 'Salvando...' : 'Salvar perfil'}
            </button>
          </div>

          {/* Conexão com parceiro */}
          <div className="glass-card p-5 md:p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(197, 139, 90, .14)' }}>
                <Users size={15} style={{ color: 'var(--p-accent2)' }} />
              </div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--p-ink2)' }}>Conexão Familiar</h2>
              {isShared && (
                <span className="ml-auto text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">Ativo</span>
              )}
            </div>

            {isShared ? (
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 text-sm text-emerald-700 dark:text-emerald-400">
                Conectado com <strong>{partnerName}</strong>. Vocês compartilham as finanças.
              </div>
            ) : (
              <div className="bg-amber-500/10 border border-amber-500/15 rounded-xl p-3 text-xs text-amber-700 dark:text-amber-400">
                <strong>Como funciona:</strong> Seu parceiro(a) precisa ter feito login no app com o e-mail Google antes de ser conectado.
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] mb-1.5" style={{ color: 'var(--p-ink2)' }}>E-mail do parceiro(a)</label>
              <div className="flex items-center gap-2.5 px-3 py-3 rounded-xl border-2 border-[var(--p-line)] bg-[var(--p-card2)] focus-within:border-[var(--p-accent)] focus-within:ring-2 focus-within:ring-[var(--p-accent-soft)] transition">
                <Mail size={15} className="flex-shrink-0" style={{ color: 'var(--p-muted)' }} />
                <input
                  type="email"
                  placeholder="email@exemplo.com"
                  value={partnerEmail}
                  onChange={e => setPartnerEmail(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleShare()}
                  className="flex-1 bg-transparent outline-none text-sm placeholder:text-[var(--p-muted)]"
                  style={{ color: 'var(--p-ink)' }}
                />
              </div>
            </div>

            {shareAlert && <Alert type={shareAlert.type} msg={shareAlert.msg} onClose={() => setShareAlert(null)} />}

            <button onClick={handleShare} disabled={shareLoading} className="btn-secondary w-full justify-center">
              {shareLoading ? <Loader2 size={16} className="animate-spin" /> : <Users size={16} />}
              {shareLoading ? 'Conectando...' : 'Compartilhar com parceiro(a)'}
            </button>
          </div>

          {/* Painel Admin — só visível para admin */}
          {!isLocalMode && userRole === 'admin' && (
            <div className="glass-card p-5 md:p-6 space-y-5 lg:col-span-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'var(--p-accent-soft)' }}>
                  <Shield size={15} style={{ color: 'var(--p-accent)' }} />
                </div>
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--p-ink2)' }}>Painel Admin</h2>
                <Crown size={14} className="ml-1" style={{ color: 'var(--p-accent)' }} />
              </div>

              <p className="text-xs" style={{ color: 'var(--p-muted)' }}>Gerencie os papéis de todos os usuários da plataforma.</p>

              {roleAlert && <Alert type={roleAlert.type} msg={roleAlert.msg} onClose={() => setRoleAlert(null)} />}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {allUsers.map(u => (
                  <div key={u.id} className="flex items-center gap-3 p-3 rounded-xl bg-secondary/30 hover:bg-secondary/50 transition">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                      <span className="text-xs font-bold text-primary-foreground">{(u.full_name || u.email || '?')[0].toUpperCase()}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate" style={{ color: 'var(--p-ink)' }}>{u.full_name || '—'}</p>
                      <p className="text-xs truncate" style={{ color: 'var(--p-muted)' }}>{u.email}</p>
                    </div>
                    <select
                      value={u.role || 'user'}
                      onChange={e => handleRoleChange(u.id, e.target.value)}
                      disabled={u.id === userId} // admin não muda seu próprio role
                      className="text-xs px-2 py-1.5 rounded-lg border border-border bg-secondary/50 text-foreground outline-none disabled:opacity-40"
                    >
                      <option value="user">Usuário</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                ))}
                {allUsers.length === 0 && (
                  <p className="text-xs text-center py-4 md:col-span-2" style={{ color: 'var(--p-muted)' }}>Carregando usuários...</p>
                )}
              </div>
            </div>
          )}

          {/* Open Finance */}
          <div className="lg:col-span-2">
            <ConnectBank />
          </div>

        </div>
      </main>
    </div>
  )
}
