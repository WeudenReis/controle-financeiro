'use client'

import { useMemo, useState } from 'react'
import { X } from '@phosphor-icons/react'
import type { PlanItem } from '@/types/finance'
import { Button, IconButton } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Input } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { MoneyInput } from '@/components/ui/money-input'
import { Pagination } from '@/components/ui/pagination'
import { Sheet } from '@/components/ui/sheet'
import { toast } from '@/components/ui/toast'
import { monthName, shortDate } from '@/lib/client/format'
import { useSnapshot } from '@/lib/client/use-snapshot'
import { formatBRL, plainBRL, toCents } from '@/lib/domain/money'
import { fold } from '@/lib/domain/normalize'
import { planCandidates, type PlanInput, type PlanLine, type PlanMonth } from '@/lib/domain/plan'
import { SPEND_NOTE } from './plan-utils'

interface Props {
  line: PlanLine | null
  view: PlanMonth
  input: PlanInput
  onClose: () => void
  onEdit: (item: PlanItem) => void
  onPayDebt: (debtId: string) => void
}

export function LineSheet({ line, ...rest }: Props) {
  return (
    <Sheet open={!!line} onClose={rest.onClose} title={line?.item.name ?? 'Conta'}>
      {line && <Body key={`${line.item.id} ${rest.view.month} ${line.expected}`} line={line} {...rest} />}
    </Sheet>
  )
}

function statusText(l: PlanLine, view: PlanMonth, today: string): string {
  const income = l.item.kind === 'entrada'
  if (l.item.kind === 'reserva') return SPEND_NOTE[l.item.moment]
  if (l.state === 'pulado') return `Fora de ${monthName(view.month)}`
  if (l.state === 'parcial') return `Faltam ${formatBRL(l.expected - l.paid)}`
  if (l.state === 'pago') {
    const other = Math.abs(l.paid - l.expected) >= 1 ? `, previsto ${formatBRL(l.expected)}` : ''
    return `${income ? 'Recebido' : 'Paga'}${l.date ? ` em ${shortDate(l.date)}` : ''}${other}`
  }
  if (income) return 'Ainda não chegou'
  return view.month < today.slice(0, 7) ? 'Sem pagamento' : 'Falta pagar'
}

function Body({ line, view, input, onClose, onEdit, onPayDebt }: Props & { line: PlanLine }) {
  const { markPlan, linkPlan, deletePlanItem } = useSnapshot()
  const { item, state } = line
  const income = item.kind === 'entrada'
  const [cents, setCents] = useState(toCents(line.expected))
  const [picking, setPicking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const month = view.month
  const quiet = () => undefined

  const mark = (next: 'pago' | 'pulado' | null, amount: number | null = null) =>
    markPlan({ item_id: item.id, month, state: next, amount, date: next === 'pago' ? input.today : null }).catch(quiet)

  return (
    <div className="flex flex-col gap-5 pb-2">
      <div>
        <Money value={state === 'pago' ? line.paid : line.expected} className="p-money-l" />
        <p className={`mt-1 text-base ${state === 'parcial' ? 'text-p-warn' : state === 'pago' ? 'text-p-in' : 'text-p-ink-2'}`}>{statusText(line, view, input.today)}</p>
      </div>

      {line.payments.length > 0 && (
        <ul className="p-divide border-y border-p-line">
          {line.payments.map((p) => (
            <li key={p.id} className="flex min-h-14 items-center gap-3 py-1">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base">{p.label}</span>
                <span className="block text-sm tabular-nums text-p-ink-2">{shortDate(p.date)}</span>
              </span>
              <Money value={p.amount} className="shrink-0 text-base font-medium" />
              {p.transaction_id && (
                <IconButton aria-label={`${formatBRL(p.amount)} de ${shortDate(p.date)} não é ${income ? 'desta entrada' : 'desta conta'}`} onClick={() => linkPlan({ transaction_id: p.transaction_id!, item_id: null, month: null }).then(() => toast.success('Tirado desta conta'), quiet)} className="-mr-2">
                  <X size={18} weight="bold" aria-hidden />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}

      {item.kind !== 'reserva' && (
        <div className="flex flex-col gap-2">
          {state === 'falta' &&
            (item.debt_id ? (
              <Button size="lg" block onClick={() => onPayDebt(item.debt_id!)}>
                Registrar pagamento
              </Button>
            ) : (
              <div className="flex items-end gap-2">
                <Field label={income ? 'Quanto chegou' : 'Quanto pagou'} className="min-w-0 flex-1">
                  {(p) => <MoneyInput {...p} cents={cents} onChange={setCents} />}
                </Field>
                {/* o foco começa aqui: no campo, o iPhone abriria o teclado sozinho */}
                <Button data-autofocus disabled={cents <= 0} onClick={() => mark('pago', cents / 100)}>
                  {income ? 'Já recebi' : 'Já paguei'}
                </Button>
              </div>
            ))}
          {state === 'parcial' && (
            <Button size="lg" block onClick={() => mark('pago', line.paid)}>
              Fechar em {formatBRL(line.paid)}
            </Button>
          )}
          {(state === 'pulado' || (state === 'pago' && line.mark)) && (
            <Button variant="secondary" block onClick={() => mark(null)}>
              {state === 'pulado' ? 'Voltar para o mês' : 'Desmarcar'}
            </Button>
          )}
          {state !== 'pulado' && !(state === 'pago' && !line.manual) && (
            <Button variant="secondary" block onClick={() => setPicking(true)}>
              Achar no extrato
            </Button>
          )}
          {state === 'falta' && (
            <Button variant="ghost" block onClick={() => mark('pulado')}>
              {income ? 'Não vem' : 'Não vou pagar'} em {monthName(month)}
            </Button>
          )}
          {item.match.length === 0 && state !== 'pulado' && <p className="text-sm text-p-ink-2">Ache no extrato uma vez e o Poupi reconhece sozinho nos próximos meses.</p>}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => onEdit(item)}>
          Editar
        </Button>
        <Button variant="secondary" className="border-p-out text-p-out" onClick={() => setDeleting(true)}>
          Apagar
        </Button>
      </div>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Achar no extrato" stacked>
        <Picker
          line={line}
          view={view}
          input={input}
          onPick={(id) => {
            setPicking(false)
            linkPlan({ transaction_id: id, item_id: item.id, month }).then(() => toast.success(`Ligado a ${item.name}`), quiet)
          }}
        />
      </Sheet>
      <ConfirmDialog
        open={deleting}
        title={`Apagar ${item.name}?`}
        message={item.kind === 'reserva' ? 'Some de todos os meses do plano.' : 'Some de todos os meses do plano. Se ela só acabou, escolha o último mês em Editar.'}
        confirmLabel="Apagar"
        onClose={() => setDeleting(false)}
        onConfirm={() => {
          setDeleting(false)
          onClose()
          deletePlanItem(item.id).then(() => toast.success('Apagada do plano'), quiet)
        }}
      />
    </div>
  )
}

const PAGE = 6

function Picker({ line, view, input, onPick }: { line: PlanLine; view: PlanMonth; input: PlanInput; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const all = useMemo(() => planCandidates(input, view, line), [input, view, line])
  const list = useMemo(() => {
    const q = fold(query.trim())
    return q ? all.filter((t) => fold(`${t.description} ${t.notes ?? ''} ${plainBRL(t.amount)}`).includes(q)) : all
  }, [all, query])
  return (
    <div className="flex flex-col gap-3 pb-2">
      <Input
        type="search"
        aria-label="Buscar no extrato"
        placeholder="Nome ou valor"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setPage(1)
        }}
      />
      {list.length === 0 ? (
        <p className="py-3 text-base text-p-ink-2">Nenhum lançamento livre perto de {monthName(view.month)}.</p>
      ) : (
        <ul className="p-divide">
          {list.slice((page - 1) * PAGE, page * PAGE).map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onPick(t.id)} className="flex min-h-14 w-full items-center gap-3 rounded-ctl py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base">{t.description}</span>
                  <span className="block text-sm tabular-nums text-p-ink-2">{shortDate(t.date)}</span>
                </span>
                <Money value={t.amount} className="shrink-0 text-base font-medium" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE} total={list.length} onChange={setPage} label="lançamentos" />
    </div>
  )
}
