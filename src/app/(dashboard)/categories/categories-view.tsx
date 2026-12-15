'use client'

import { useMemo, useState } from 'react'
import { Plus } from '@phosphor-icons/react'
import type { Category, TransactionType } from '@/types/finance'
import { CategoryRow } from '@/components/categories/category-row'
import { CategorySheet } from '@/components/categories/category-sheet'
import { PageShell } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Segmented } from '@/components/ui/segmented'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { plural } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { monthKey } from '@/lib/domain/dates'
import { fold } from '@/lib/domain/normalize'

type Tab = 'despesa' | 'receita'

// Ícone sugerido para um nome que veio do banco.
const HINTS: Array<[RegExp, string]> = [
  [/supermerc|mercad|feira|hortifruti|atacad/, 'ShoppingCart'],
  [/restaur|aliment|lanche|padaria|comida|delivery|bar /, 'ForkKnife'],
  [/transporte|uber|taxi|onibus|metro|combust|posto|estacion/, 'Car'],
  [/saude|farmac|medic|hospital|dentis/, 'FirstAidKit'],
  [/educa|escola|curso|faculdade|livro/, 'GraduationCap'],
  [/lazer|entreten|jogo|cinema|streaming|show/, 'GameController'],
  [/viagem|hotel|passagem|turismo/, 'Airplane'],
  [/casa|moradia|aluguel|condominio|reforma/, 'House'],
  [/compras|vestu|roupa|loja|shopping/, 'TShirt'],
  [/assinatura/, 'Repeat'],
  [/energia|luz|agua|internet|telefone|servico|conta/, 'Receipt'],
  [/transfer|banco|tarifa|taxa/, 'Bank'],
  [/invest|rendiment|dividendo/, 'ChartLineUp'],
  [/salario|renda|pagamento|trabalho/, 'Briefcase'],
  [/pet|animal|veterin/, 'PawPrint'],
  [/presente|doac/, 'Gift'],
]

function suggestIcon(name: string): string {
  const n = fold(name) + ' '
  const hit = HINTS.find(([re]) => re.test(n))
  return hit ? hit[1] : 'Tag'
}

type SheetState = { open: false } | { open: true; category: Category | null }

export function CategoriesView() {
  const { data, error, isLoading, summary, today, addCategory } = useSnapshot()
  const [tab, setTab] = useState<Tab>('despesa')
  const [sheet, setSheet] = useState<SheetState>({ open: false })
  const [adopting, setAdopting] = useState<string | null>(null)

  const month = monthKey(today)
  const sum = useMemo(() => summary(month), [summary, month])
  const categories = useMemo(() => data?.categories ?? [], [data])
  const budgets = data?.budgets

  const spent = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of sum.byCategory) m.set(`despesa|${c.name}`, c.amount)
    for (const c of sum.incomeByCategory) m.set(`receita|${c.name}`, c.amount)
    return m
  }, [sum])

  const limits = useMemo(() => new Map((budgets ?? []).map((b) => [b.category, b.limit])), [budgets])

  const list = useMemo(() => {
    const out = categories.filter((c) => c.type === tab)
    // "Outros" sempre por último; o resto em ordem alfabética
    return out.sort((a, b) => (a.name === 'Outros' ? 1 : b.name === 'Outros' ? -1 : a.name.localeCompare(b.name, 'pt-BR')))
  }, [categories, tab])

  // contagem de lançamentos por (tipo, categoria) e nomes que não são categoria do app
  const usage = useMemo(() => {
    const m = new Map<string, number>()
    for (const t of data?.transactions ?? []) {
      const k = `${t.type}|${t.category}`
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return m
  }, [data])

  const fromBank = useMemo(() => {
    const known = new Set(categories.map((c) => `${c.type}|${fold(c.name)}`))
    const out: Array<{ name: string; count: number }> = []
    for (const [k, count] of Array.from(usage.entries())) {
      const [type, ...rest] = k.split('|')
      const name = rest.join('|')
      if (type !== tab || !name.trim()) continue
      if (!known.has(`${type}|${fold(name)}`)) out.push({ name, count })
    }
    return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'))
  }, [usage, categories, tab])

  async function adopt(name: string) {
    setAdopting(name)
    try {
      await addCategory({ name, type: tab as TransactionType, icon: suggestIcon(name) })
      toast.success('Categoria criada')
    } catch {
      // o aviso do erro já foi mostrado
    } finally {
      setAdopting(null)
    }
  }

  const newButton = (
    <Button onClick={() => setSheet({ open: true, category: null })}>
      <Plus size={18} weight="bold" aria-hidden />
      Nova categoria
    </Button>
  )

  if (error && !data) {
    return (
      <PageShell title="Categorias">
        <div className="p-card">
          <EmptyState icon="Warning" title="Não foi possível carregar as categorias" text={error.message}>
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          </EmptyState>
        </div>
      </PageShell>
    )
  }

  const editing = sheet.open ? sheet.category : null
  const editingLimit = editing && editing.type === 'despesa' ? (limits.get(editing.name) ?? null) : null

  return (
    <PageShell title="Categorias" action={newButton} actionOnMobile>
      <div className="flex flex-col gap-4 max-lg:mt-4 lg:gap-6">
        <div className="flex flex-col gap-2">
          <Segmented
            aria-label="Tipo de categoria"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'despesa', label: 'Gastos' },
              { value: 'receita', label: 'Recebidos' },
            ]}
            className="lg:max-w-[320px]"
          />
          {tab === 'despesa' && <p className="text-sm text-p-ink-2">Toque numa categoria para mudar o nome, o ícone e o limite do mês.</p>}
        </div>

        {isLoading || !data ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="p-card">
            <EmptyState icon="Tag" title="Nenhuma categoria aqui" text="Crie uma para organizar seus lançamentos.">
              {newButton}
            </EmptyState>
          </div>
        ) : (
          <ul className="p-card p-divide overflow-hidden" aria-label={tab === 'despesa' ? 'Categorias de gasto' : 'Categorias de recebido'}>
            {list.map((c) => (
              <li key={c.id}>
                <CategoryRow
                  category={c}
                  amount={spent.get(`${c.type}|${c.name}`) ?? 0}
                  limit={c.type === 'despesa' ? (limits.get(c.name) ?? null) : null}
                  editable={!(c.name === 'Outros' && c.type === 'receita')}
                  onOpen={() => setSheet({ open: true, category: c })}
                />
              </li>
            ))}
          </ul>
        )}

        {data && fromBank.length > 0 && (
          <section aria-labelledby="vieram-do-banco" className="p-card">
            <div className="px-4 pb-1 pt-4 lg:px-5 lg:pt-5">
              <h2 id="vieram-do-banco" className="text-xl font-semibold">
                Vieram do banco
              </h2>
              <p className="mt-1 text-sm text-p-ink-2">Nomes que chegaram nos lançamentos importados e ainda não são categorias suas.</p>
            </div>
            <ul className="p-divide mt-2">
              {fromBank.map((b) => (
                <li key={b.name} className="flex items-center gap-3 px-4 py-3 lg:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-medium">{b.name}</p>
                    <p className="text-sm text-p-ink-2">
                      {b.count} {plural(b.count, 'lançamento', 'lançamentos')}
                    </p>
                  </div>
                  <Button variant="secondary" onClick={() => adopt(b.name)} loading={adopting === b.name} disabled={adopting !== null && adopting !== b.name} aria-label={`Criar categoria ${b.name}`}>
                    Criar categoria
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {sheet.open && (
        <CategorySheet
          key={editing?.id ?? 'nova'}
          category={editing}
          type={editing ? editing.type : tab}
          limit={editingLimit}
          usage={editing ? (usage.get(`${editing.type}|${editing.name}`) ?? 0) : 0}
          existing={categories}
          onClose={() => setSheet({ open: false })}
        />
      )}
    </PageShell>
  )
}
