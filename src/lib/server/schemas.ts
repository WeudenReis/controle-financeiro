// Validação (Zod 4) do que entra pela API. Mensagens em português.
import { z } from 'zod'
import { REMINDER_TEXT_MAX, REPEAT_MIN_MINUTES } from '@/lib/domain/reminders'

const MAX_REAIS = 20_000_000 // 2 bilhões de centavos cabem em integer do Postgres

const text = (label: string, max: number) =>
  z.string({ error: `Informe ${label}.` }).trim().min(1, { error: `Informe ${label}.` }).max(max, { error: `${label} é longo demais (máximo ${max} caracteres).` })

export const dateSchema = z.iso
  .date({ error: 'Data inválida: use o formato AAAA-MM-DD.' })
  .refine(d => d >= '1990-01-01' && d <= '2100-12-31', { error: 'Data fora do intervalo aceito.' })
const positiveMoney = z
  .number({ error: 'Informe um valor numérico.' })
  .finite({ error: 'Informe um valor numérico.' })
  .min(0.01, { error: 'O valor precisa ser maior que zero.' })
  .max(MAX_REAIS, { error: 'Valor alto demais.' })
const type = z.enum(['receita', 'despesa'], { error: 'Tipo inválido: use receita ou despesa.' })
const status = z.enum(['pago', 'pendente', 'agendado'], { error: 'Status inválido.' })
const nature = z.enum(['comum', 'transferencia', 'fatura', 'investimento', 'estorno', 'ignorada'], { error: 'Natureza inválida.' })
const notes = z.string().trim().max(1000, { error: 'A observação é longa demais.' }).nullable()
const icon = z.string().trim().regex(/^[A-Za-z][A-Za-z0-9]{0,39}$/, { error: 'Ícone inválido: use o nome do ícone do Phosphor.' })

export const transactionInputSchema = z.object({
  description: text('a descrição', 200),
  amount: positiveMoney,
  type,
  category: text('a categoria', 80),
  date: dateSchema,
  status: status.optional(),
  notes: notes.optional(),
  is_recurring: z.boolean().optional(),
  wallet_id: z.uuid({ error: 'Carteira inválida.' }).nullable().optional(),
  account_id: z.uuid({ error: 'Conta inválida.' }).nullable().optional(),
}).refine(v => !(v.wallet_id && v.account_id), { error: 'Escolha uma conta ou uma carteira, não as duas.' })

export const transactionPatchSchema = z
  .object({
    description: text('a descrição', 200),
    amount: positiveMoney,
    type,
    category: text('a categoria', 80),
    date: dateSchema,
    status,
    notes,
    nature,
    is_recurring: z.boolean(),
    wallet_id: z.uuid({ error: 'Carteira inválida.' }).nullable(),
    account_id: z.uuid({ error: 'Conta inválida.' }).nullable(),
  })
  .partial()
  .refine(v => Object.values(v).some(x => x !== undefined), { error: 'Nada para alterar.' })
  .refine(v => !(v.wallet_id && v.account_id), { error: 'Escolha uma conta ou uma carteira, não as duas.' })

export const categorizeSchema = z
  .object({
    category: text('a categoria', 80).optional(),
    nature: nature.optional(),
    apply_to_similar: z.boolean({ error: 'Informe apply_to_similar (true ou false).' }),
  })
  .refine(v => v.category !== undefined || v.nature !== undefined, { error: 'Informe a categoria ou a natureza.' })

export const categoryCreateSchema = z.object({
  name: text('o nome', 60),
  type,
  icon: icon.optional(),
})

export const categoryPatchSchema = z
  .object({ name: text('o nome', 60), icon })
  .partial()
  .refine(v => v.name !== undefined || v.icon !== undefined, { error: 'Nada para alterar.' })

export const budgetSchema = z.object({
  category: text('a categoria', 80),
  limit: z.number({ error: 'Informe o limite.' }).finite().min(0, { error: 'O limite não pode ser negativo.' }).max(MAX_REAIS, { error: 'Valor alto demais.' }),
})

export const settingsSchema = z.object({
  full_name: z.string({ error: 'Informe o nome.' }).trim().max(120, { error: 'O nome é longo demais.' }),
  monthly_income: z.number({ error: 'Informe a renda mensal.' }).finite().min(0, { error: 'A renda não pode ser negativa.' }).max(MAX_REAIS, { error: 'Valor alto demais.' }),
})

export const vaultSchema = z.union([z.object({ closed: z.boolean() }), z.object({ transaction_id: z.uuid({ error: 'Lançamento inválido.' }), meant: z.boolean() })], { error: 'Pedido inválido.' })

export const recurrenceSchema = z.object({
  key: text('a chave', 200),
  decision: z.enum(['sim', 'nao'], { error: 'Decisão inválida: use sim, nao ou null.' }).nullable(),
  label: z.string().trim().max(120).nullable().optional(),
})

export const goalInputSchema = z.object({
  name: text('o nome', 80),
  target: positiveMoney,
  deadline: dateSchema.nullable().optional(),
  icon: icon.optional(),
})

export const goalPatchSchema = z
  .object({
    name: text('o nome', 80),
    target: positiveMoney,
    deadline: dateSchema.nullable(),
    icon,
    archived: z.boolean(),
  })
  .partial()
  .refine(v => Object.values(v).some(x => x !== undefined), { error: 'Nada para alterar.' })

export const contributionSchema = z.object({
  amount: z
    .number({ error: 'Informe o valor do aporte.' })
    .finite()
    .refine(v => v !== 0, { error: 'O aporte não pode ser zero.' })
    .refine(v => Math.abs(v) <= MAX_REAIS, { error: 'Valor alto demais.' }),
  date: dateSchema.optional(),
  note: z.string().trim().max(300, { error: 'A anotação é longa demais.' }).nullable().optional(),
})

// ── Dívidas ──
const debtNote = z.string().trim().max(500, { error: 'A anotação é longa demais.' }).nullable()

export const debtInputSchema = z.object({
  name: text('para quem é', 80),
  total: positiveMoney,
  monthly: positiveMoney.nullable().optional(),
  note: debtNote.optional(),
})

export const debtPatchSchema = z
  .object({ name: text('para quem é', 80), total: positiveMoney, monthly: positiveMoney.nullable(), note: debtNote })
  .partial()
  .refine(v => Object.values(v).some(x => x !== undefined), { error: 'Nada para alterar.' })

export const debtPaymentSchema = z.object({
  amount: positiveMoney,
  date: dateSchema.optional(),
  note: z.string().trim().max(300, { error: 'A anotação é longa demais.' }).nullable().optional(),
})

// ── Plano do mês ──
const month = z.string({ error: 'Informe o mês.' }).regex(/^20\d{2}-(0[1-9]|1[0-2])$/, { error: 'Mês inválido: use o formato AAAA-MM.' })
const planItem = z.object({
  kind: z.enum(['entrada', 'conta', 'reserva'], { error: 'Tipo inválido.' }),
  name: text('o nome', 80),
  amount: positiveMoney,
  moment: z.enum(['salario', 'comissao'], { error: 'Escolha o recebimento.' }),
  match: z.array(text('o nome no extrato', 200)).max(12, { error: 'São nomes demais para a mesma conta.' }),
  match_amount: positiveMoney.nullable(),
  varies: z.boolean(),
  from_month: month,
  until_month: month.nullable(),
  debt_id: z.uuid({ error: 'Dívida inválida.' }).nullable(),
})

export const planItemSchema = planItem.partial({ match: true, match_amount: true, varies: true, from_month: true, until_month: true, debt_id: true })
export const planItemPatchSchema = planItem
  .omit({ kind: true })
  .partial()
  .refine(v => Object.values(v).some(x => x !== undefined), { error: 'Nada para alterar.' })

export const planMarkSchema = z.object({
  item_id: z.uuid({ error: 'Conta inválida.' }),
  month,
  state: z.enum(['pago', 'pulado'], { error: 'Marcação inválida.' }).nullable(),
  amount: positiveMoney.nullable().optional(),
  date: dateSchema.nullable().optional(),
})

export const planLinkSchema = z
  .object({
    transaction_id: z.uuid({ error: 'Lançamento inválido.' }),
    item_id: z.uuid({ error: 'Conta inválida.' }).nullable(),
    month: month.nullable(),
  })
  .refine(v => !v.item_id || v.month, { error: 'Informe o mês.' })

// ── Quadro ──
const cardLabel = z.enum(['verde', 'ambar', 'vermelho', 'azul', 'cinza'], { error: 'Etiqueta inválida.' })
const position = z.number({ error: 'Posição inválida.' }).finite({ error: 'Posição inválida.' })

export const boardCreateSchema = z.object({ name: text('o nome', 80) })
export const boardPatchSchema = z
  .object({ name: text('o nome', 80), position })
  .partial()
  .refine(v => v.name !== undefined || v.position !== undefined, { error: 'Nada para alterar.' })

export const columnCreateSchema = z.object({ name: text('o nome', 60) })
export const columnPatchSchema = boardPatchSchema

export const cardCreateSchema = z.object({
  column_id: z.uuid({ error: 'Coluna inválida.' }),
  title: text('o título', 160),
  notes: z.string().trim().max(2000, { error: 'A anotação é longa demais.' }).nullable().optional(),
  amount: positiveMoney.nullable().optional(),
  due_date: dateSchema.nullable().optional(),
  label: cardLabel.nullable().optional(),
  goal_id: z.uuid({ error: 'Meta inválida.' }).nullable().optional(),
})

export const cardPatchSchema = z
  .object({
    column_id: z.uuid({ error: 'Coluna inválida.' }),
    title: text('o título', 160),
    notes: z.string().trim().max(2000, { error: 'A anotação é longa demais.' }).nullable(),
    amount: positiveMoney.nullable(),
    due_date: dateSchema.nullable(),
    label: cardLabel.nullable(),
    goal_id: z.uuid({ error: 'Meta inválida.' }).nullable(),
    position,
  })
  .partial()
  .refine(v => Object.values(v).some(x => x !== undefined), { error: 'Nada para alterar.' })

// ── Open Finance ──
export const syncBodySchema = z.object({
  force: z.boolean({ error: 'force precisa ser verdadeiro ou falso.' }).optional(),
  refresh: z.boolean({ error: 'refresh precisa ser verdadeiro ou falso.' }).optional(),
})

export const connectTokenSchema = z.object({
  itemId: z.string().trim().min(1).max(100).optional(),
})

export const bankItemSchema = z.object({
  itemId: z
    .string({ error: 'Informe o itemId do banco.' })
    .trim()
    .regex(/^[A-Za-z0-9_-]{3,100}$/, { error: 'itemId inválido.' }),
  name: text('o nome do banco', 60),
})

// Saldo de carteira pode ficar negativo (faltou registrar uma entrada)
const walletBalance = z.number({ error: 'Informe o saldo.' }).finite().min(-MAX_REAIS, { error: 'Valor alto demais.' }).max(MAX_REAIS, { error: 'Valor alto demais.' })
export const walletInputSchema = z.object({ name: text('o nome', 40), balance: walletBalance })
export const walletPatchSchema = walletInputSchema.partial().refine(v => v.name !== undefined || v.balance !== undefined, { error: 'Nada para alterar.' })
export const walletCheckinSchema = z.object({
  balance: walletBalance,
  category: text('a categoria', 80).optional(),
  split: z.array(z.object({ category: text('a categoria', 80), amount: positiveMoney })).max(12, { error: 'Categorias demais.' }).optional(),
  received: z.array(z.object({ amount: positiveMoney, date: dateSchema })).max(10, { error: 'Entradas demais de uma vez.' }).optional(),
  income: z.object({ description: text('a descrição', 200), category: text('a categoria', 80) }).optional(),
})

export const shortcutCreateSchema = z.object({ wallet_id: z.uuid({ error: 'Carteira inválida.' }) })
// vem do Atalho do iPhone: valor e lugar podem faltar ou chegar vazios
const loose = z.union([z.string().max(300), z.number(), z.null()]).optional()
export const shortcutPurchaseSchema = z.object({ codigo: z.string({ error: 'Falta o código.' }).trim().min(1, { error: 'Falta o código.' }).max(200), valor: loose, lugar: loose })

// ── Notas ──
const NOTE_B64_MAX = 2_800_000 // cerca de 2 MB de documento
const b64 = z
  .string({ error: 'Dados da nota inválidos.' })
  .max(NOTE_B64_MAX, { error: 'A nota é grande demais.' })
  .regex(/^[A-Za-z0-9+/]*={0,2}$/, { error: 'Dados da nota inválidos.' })
const deviceId = z.string({ error: 'Aparelho inválido.' }).regex(/^[A-Za-z0-9-]{8,64}$/, { error: 'Aparelho inválido.' })

export const noteSyncSchema = z.object({
  by: deviceId,
  // versão dos formatos que este aparelho conhece (NOTE_FORMAT); o app antigo não manda
  format: z.number().int().default(1),
  // o que este aparelho já tem (vetor de estado do Yjs)
  have: b64.max(100_000),
  // o que ele escreveu e o servidor ainda não viu
  update: b64.optional(),
  place: z.object({ pos: z.number().int().min(0).max(10_000_000) }).optional(),
  // só quem acabou de criar a nota pode fazê-la nascer; os demais recebem 404 se ela foi apagada de vez
  create: z.object({ folder_id: z.uuid({ error: 'Pasta inválida.' }).nullable() }).optional(),
})

export const notePatchSchema = z
  .object({ pinned: z.boolean(), folder_id: z.uuid({ error: 'Pasta inválida.' }).nullable(), deleted: z.boolean() })
  .partial()
  .refine(v => Object.keys(v).length > 0, { error: 'Nada para alterar.' })

export const noteFolderSchema = z.object({ name: text('o nome da pasta', 60) })

// ── Lembretes ──
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Horário inválido.' })
const reminderFields = z.object({
  text: text('o que lembrar', REMINDER_TEXT_MAX),
  at: z.iso.datetime({ error: 'Escolha o dia e a hora.', offset: true }),
  every: z.number().int().min(1, { error: 'Escolha um número a partir de 1.' }).max(999, { error: 'Intervalo grande demais.' }).nullable().default(null),
  unit: z.enum(['minute', 'hour', 'day', 'week', 'month', 'year']).nullable().default(null),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  from: clockTime.nullable().default(null),
  to: clockTime.nullable().default(null),
  until: dateSchema.nullable().default(null),
  alarm: z.boolean().default(false),
  insist: z.union([z.literal(5), z.literal(10), z.literal(30), z.literal(60)], { error: 'Intervalo inválido.' }).nullable().default(null),
})
type ReminderFields = z.infer<typeof reminderFields>

// O que não vale para o tipo escolhido sai: a regra guardada é só a que toca.
const tidy = <T extends ReminderFields>(r: T): T => {
  const repeats = r.every !== null && r.unit !== null
  const short = repeats && (r.unit === 'minute' || r.unit === 'hour')
  const windowed = short && r.from !== null && r.to !== null && r.from !== r.to
  return {
    ...r,
    every: repeats ? r.every : null,
    unit: repeats ? r.unit : null,
    weekdays: repeats && r.unit === 'week' ? Array.from(new Set(r.weekdays)).sort() : [],
    from: windowed ? r.from : null,
    to: windowed ? r.to : null,
    until: repeats ? r.until : null,
    insist: r.alarm ? null : r.insist,
  }
}
const often = (r: ReminderFields) => r.unit !== 'minute' || r.every === null || r.every >= REPEAT_MIN_MINUTES
const oftenError = { error: `O menor intervalo é de ${REPEAT_MIN_MINUTES} minutos.` }

export const reminderCreateSchema = reminderFields
  .extend({ id: z.uuid({ error: 'Lembrete inválido.' }), note_id: z.uuid({ error: 'Nota inválida.' }).nullable().default(null), line: z.boolean().default(false) })
  .refine(often, oftenError)
  .transform(tidy)
export const reminderUpdateSchema = reminderFields.refine(often, oftenError).transform(tidy)
export const reminderSnoozeSchema = z.object({ until: z.iso.datetime({ error: 'Horário inválido.', offset: true }) })

export const billNoticesSchema = z.object({ on: z.boolean(), time: clockTime })

// Só os serviços de notificação dos navegadores: o servidor não manda nada para outro endereço.
const PUSH_HOST = /^(web\.push\.apple\.com|fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/
const pushEndpoint = z
  .string({ error: 'Aparelho inválido.' })
  .max(1000)
  .refine(
    v => {
      try {
        const u = new URL(v)
        return u.protocol === 'https:' && !u.port && PUSH_HOST.test(u.hostname)
      } catch {
        return false
      }
    },
    { error: 'Este navegador usa um serviço de notificação que o Poupi não conhece.' },
  )
const pushKey = z.string({ error: 'Aparelho inválido.' }).regex(/^[A-Za-z0-9_-]{16,200}={0,2}$/, { error: 'Aparelho inválido.' })
export const pushDeviceSchema = z.object({ endpoint: pushEndpoint, keys: z.object({ p256dh: pushKey, auth: pushKey }), old: z.string().max(1000).optional() })
export const pushEndpointSchema = z.object({ endpoint: pushEndpoint })
