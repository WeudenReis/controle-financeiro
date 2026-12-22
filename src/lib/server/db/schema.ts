// Esquema do banco do Poupi (Postgres, esquema próprio `poupi`).
// Dinheiro SEMPRE em centavos (inteiro). Datas de lançamento são `date` (sem hora),
// lidas e gravadas como texto 'YYYY-MM-DD' (fuso de Brasília, decidido por quem grava).
// RLS ligado em todas as tabelas e sem política: ninguém entra pela API pública do
// Supabase; só o servidor, com o usuário dono do banco.
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { ActivityEntity, CardLabel, NotePlace, PlanKind, PlanMark, PlanMoment, RepeatUnit, TransactionNature, TransactionSource, TransactionStatus, TransactionType } from '@/types/finance'

export const poupi = pgSchema('poupi')

const createdAt = () => timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow()
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

export const bankItems = poupi
  .table('bank_items', {
    item_id: text('item_id').primaryKey(),
    name: text('name').notNull(),
    connector_name: text('connector_name'),
    status: text('status').$type<'ok' | 'reconnect' | 'error'>().notNull().default('ok'),
    last_sync_at: ts('last_sync_at'),
    last_error: text('last_error'),
    invested_cents: integer('invested_cents'),
    created_at: createdAt(),
  })
  .enableRLS()

export const accounts = poupi
  .table(
    'accounts',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      item_id: text('item_id').notNull(),
      external_id: text('external_id').notNull(),
      bank_name: text('bank_name').notNull(),
      name: text('name').notNull(),
      type: text('type').$type<'BANK' | 'CREDIT'>().notNull(),
      subtype: text('subtype'),
      number: text('number'),
      balance_cents: integer('balance_cents').notNull().default(0),
      credit_limit_cents: integer('credit_limit_cents'),
      updated_at: ts('updated_at').notNull().defaultNow(),
    },
    t => [unique('accounts_external_id_key').on(t.external_id), index('accounts_item_id_idx').on(t.item_id)],
  )
  .enableRLS()

// Carteiras fora do banco (Caju, dinheiro em mão)
export const wallets = poupi
  .table('wallets', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    opening_cents: integer('opening_cents').notNull().default(0),
    created_at: ts('created_at').notNull().defaultNow(),
  })
  .enableRLS()

export const transactions = poupi
  .table(
    'transactions',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      description: text('description').notNull(),
      amount_cents: integer('amount_cents').notNull(),
      type: text('type').$type<TransactionType>().notNull(),
      category: text('category').notNull(),
      date: date('date', { mode: 'string' }).notNull(),
      status: text('status').$type<TransactionStatus>().notNull().default('pago'),
      nature: text('nature').$type<TransactionNature>().notNull().default('comum'),
      source: text('source').$type<TransactionSource>().notNull().default('manual'),
      notes: text('notes'),
      merchant: text('merchant'),
      account_id: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
      external_id: text('external_id'),
      installment_number: integer('installment_number'),
      installment_total: integer('installment_total'),
      category_locked: boolean('category_locked').notNull().default(false),
      nature_locked: boolean('nature_locked').notNull().default(false),
      is_recurring: boolean('is_recurring').notNull().default(false),
      wallet_id: uuid('wallet_id').references(() => wallets.id, { onDelete: 'set null' }),
      created_at: createdAt(),
      updated_at: ts('updated_at').notNull().defaultNow(),
    },
    t => [
      check('transactions_amount_positive', sql`${t.amount_cents} > 0`),
      check('transactions_type_check', sql`${t.type} in ('receita', 'despesa')`),
      // único só quando não nulo: lançamentos manuais não têm external_id
      uniqueIndex('transactions_external_id_key').on(t.external_id).where(sql`${t.external_id} is not null`),
      index('transactions_date_idx').on(t.date),
      index('transactions_external_id_idx').on(t.external_id),
    ],
  )
  .enableRLS()

export const categories = poupi
  .table(
    'categories',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      name: text('name').notNull(),
      type: text('type').$type<TransactionType>().notNull(),
      icon: text('icon').notNull().default('DotsThreeCircle'),
      is_default: boolean('is_default').notNull().default(false),
    },
    t => [unique('categories_name_type_key').on(t.name, t.type)],
  )
  .enableRLS()

export const categoryRules = poupi
  .table(
    'category_rules',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      key: text('key').notNull(),
      type: text('type').$type<TransactionType>().notNull(),
      category: text('category'),
      nature: text('nature').$type<TransactionNature>(),
      created_at: createdAt(),
    },
    t => [unique('category_rules_key_type_key').on(t.key, t.type)],
  )
  .enableRLS()

export const recurrenceOverrides = poupi
  .table('recurrence_overrides', {
    key: text('key').primaryKey(),
    decision: text('decision').$type<'sim' | 'nao'>().notNull(),
    label: text('label'),
  })
  .enableRLS()

export const goals = poupi
  .table('goals', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    target_cents: integer('target_cents').notNull(),
    deadline: date('deadline', { mode: 'string' }),
    icon: text('icon').notNull().default('Target'),
    created_at: createdAt(),
    archived_at: ts('archived_at'),
  })
  .enableRLS()

export const goalContributions = poupi
  .table(
    'goal_contributions',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      goal_id: uuid('goal_id')
        .notNull()
        .references(() => goals.id, { onDelete: 'cascade' }),
      // pode ser negativo (retirada)
      amount_cents: integer('amount_cents').notNull(),
      date: date('date', { mode: 'string' }).notNull(),
      note: text('note'),
    },
    t => [index('goal_contributions_goal_id_idx').on(t.goal_id)],
  )
  .enableRLS()

// ── Dívidas: quanto devo a alguém e cada pagamento feito ──
export const debts = poupi
  .table(
    'debts',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      name: text('name').notNull(),
      total_cents: integer('total_cents').notNull(),
      // quanto combinei de pagar por mês; null = sem combinado
      monthly_cents: integer('monthly_cents'),
      note: text('note'),
      created_at: createdAt(),
    },
    t => [check('debts_total_positive', sql`${t.total_cents} > 0`)],
  )
  .enableRLS()

export const debtPayments = poupi
  .table(
    'debt_payments',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      debt_id: uuid('debt_id')
        .notNull()
        .references(() => debts.id, { onDelete: 'cascade' }),
      amount_cents: integer('amount_cents').notNull(),
      date: date('date', { mode: 'string' }).notNull(),
      note: text('note'),
      // Pix reconhecido pelo plano do mês; o mesmo lançamento nunca paga a mesma dívida duas vezes
      transaction_id: uuid('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
      // criado pelo plano: acompanha o lançamento. O que foi anotado na mão nunca é apagado sozinho
      auto: boolean('auto').notNull().default(false),
      // mês do plano que ele quitou (a conta de janeiro pode sair em 30/12)
      month: text('month'),
    },
    t => [
      check('debt_payments_amount_positive', sql`${t.amount_cents} > 0`),
      index('debt_payments_debt_id_idx').on(t.debt_id),
      uniqueIndex('debt_payments_transaction_debt_key').on(t.transaction_id, t.debt_id),
    ],
  )
  .enableRLS()

// ── Plano do mês: entradas, contas e reserva de cada recebimento ──
export const planItems = poupi
  .table(
    'plan_items',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      kind: text('kind').$type<PlanKind>().notNull(),
      name: text('name').notNull(),
      amount_cents: integer('amount_cents').notNull(),
      moment: text('moment').$type<PlanMoment>().notNull(),
      match: jsonb('match').$type<string[]>().notNull().default([]),
      match_cents: integer('match_cents'),
      varies: boolean('varies').notNull().default(false),
      from_month: text('from_month').notNull(),
      until_month: text('until_month'),
      debt_id: uuid('debt_id').references(() => debts.id, { onDelete: 'set null' }),
      created_at: createdAt(),
    },
    t => [
      check('plan_items_amount_positive', sql`${t.amount_cents} > 0`),
      check('plan_items_kind_check', sql`${t.kind} in ('entrada', 'conta', 'reserva')`),
      check('plan_items_moment_check', sql`${t.moment} in ('salario', 'comissao')`),
    ],
  )
  .enableRLS()

// Escolha do dono: este lançamento é desta conta (ou de nenhuma, com item_id nulo)
export const planLinks = poupi
  .table(
    'plan_links',
    {
      transaction_id: uuid('transaction_id')
        .primaryKey()
        .references(() => transactions.id, { onDelete: 'cascade' }),
      item_id: uuid('item_id').references(() => planItems.id, { onDelete: 'cascade' }),
      // nome que a conta aprendeu com este lançamento; desligar desaprende
      learned: text('learned'),
      month: text('month'),
    },
    t => [index('plan_links_item_id_idx').on(t.item_id)],
  )
  .enableRLS()

// Marcação na mão: pago ou fora do mês
export const planMarks = poupi
  .table(
    'plan_marks',
    {
      item_id: uuid('item_id')
        .notNull()
        .references(() => planItems.id, { onDelete: 'cascade' }),
      month: text('month').notNull(),
      state: text('state').$type<PlanMark['state']>().notNull(),
      amount_cents: integer('amount_cents'),
      date: date('date', { mode: 'string' }),
    },
    t => [primaryKey({ columns: [t.item_id, t.month] }), check('plan_marks_state_check', sql`${t.state} in ('pago', 'pulado')`)],
  )
  .enableRLS()

export const budgets = poupi
  .table('budgets', {
    category: text('category').primaryKey(),
    limit_cents: integer('limit_cents').notNull(),
  })
  .enableRLS()

export const settings = poupi
  .table('settings', {
    key: text('key').primaryKey(),
    value: jsonb('value').notNull(),
  })
  .enableRLS()

export const loginAttempts = poupi
  .table(
    'login_attempts',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      ip: text('ip').notNull(),
      success: boolean('success').notNull(),
      at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    },
    t => [index('login_attempts_ip_at_idx').on(t.ip, t.at)],
  )
  .enableRLS()

export const syncRuns = poupi
  .table('sync_runs', {
    id: uuid('id').primaryKey().defaultRandom(),
    trigger: text('trigger').$type<'manual' | 'auto' | 'cron'>().notNull(),
    started_at: ts('started_at').notNull().defaultNow(),
    finished_at: ts('finished_at'),
    imported: integer('imported').notNull().default(0),
    updated: integer('updated').notNull().default(0),
    removed: integer('removed').notNull().default(0),
    reconciled: integer('reconciled').notNull().default(0),
    error: text('error'),
  })
  .enableRLS()

// ── Registro de atividade e contador de mudanças ──
export const activityLog = poupi
  .table(
    'activity_log',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
      action: text('action').notNull(),
      entity: text('entity').$type<ActivityEntity>().notNull(),
      entity_id: text('entity_id'),
      summary: text('summary').notNull(),
      device: text('device'),
      data: jsonb('data'),
    },
    t => [index('activity_log_at_idx').on(t.at)],
  )
  .enableRLS()

// chave `rev` = contador que sobe a cada mudança gravada
export const appMeta = poupi
  .table('app_meta', {
    key: text('key').primaryKey(),
    value: jsonb('value').notNull(),
  })
  .enableRLS()

// ── Quadro (kanban) ──
export const boards = poupi
  .table('boards', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    position: doublePrecision('position').notNull().default(0),
  })
  .enableRLS()

export const boardColumns = poupi
  .table(
    'board_columns',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      board_id: uuid('board_id')
        .notNull()
        .references(() => boards.id, { onDelete: 'cascade' }),
      name: text('name').notNull(),
      position: doublePrecision('position').notNull().default(0),
    },
    t => [index('board_columns_board_id_idx').on(t.board_id)],
  )
  .enableRLS()

export const boardCards = poupi
  .table(
    'board_cards',
    {
      id: uuid('id').primaryKey().defaultRandom(),
      column_id: uuid('column_id')
        .notNull()
        .references(() => boardColumns.id, { onDelete: 'cascade' }),
      title: text('title').notNull(),
      notes: text('notes'),
      amount_cents: integer('amount_cents'),
      due_date: date('due_date', { mode: 'string' }),
      label: text('label').$type<CardLabel>(),
      goal_id: uuid('goal_id').references(() => goals.id, { onDelete: 'set null' }),
      // número fracionário: mover não renumera os vizinhos
      position: doublePrecision('position').notNull().default(0),
      created_at: createdAt(),
      updated_at: ts('updated_at').notNull().defaultNow(),
    },
    t => [index('board_cards_column_id_idx').on(t.column_id)],
  )
  .enableRLS()

// ── Notas ──
export const noteFolders = poupi
  .table('note_folders', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    created_at: createdAt(),
  })
  .enableRLS()

// O texto mora em `state` (documento Yjs em base64): dois aparelhos escrevendo juntos se somam, sem um apagar o outro.
// title, preview e body são tirados dele a cada gravação, para a lista e a busca.
export const notes = poupi
  .table(
    'notes',
    {
      // o aparelho escolhe o id: a nota só nasce no servidor quando ganha texto
      id: uuid('id').primaryKey(),
      folder_id: uuid('folder_id').references(() => noteFolders.id, { onDelete: 'set null' }),
      state: text('state').notNull(),
      title: text('title').notNull().default(''),
      preview: text('preview').notNull().default(''),
      body: text('body').notNull().default(''),
      pinned: boolean('pinned').notNull().default(false),
      version: integer('version').notNull().default(0),
      // onde o cursor ficou, e em que aparelho
      place: jsonb('place').$type<NotePlace>(),
      edited_at: ts('edited_at').notNull().defaultNow(),
      edited_by: text('edited_by'),
      created_at: createdAt(),
      deleted_at: ts('deleted_at'),
    },
    t => [index('notes_edited_at_idx').on(t.edited_at)],
  )
  .enableRLS()

// ── Lembretes ──
export const reminders = poupi
  .table(
    'reminders',
    {
      // o aparelho escolhe o id: ele vai escrito na linha da nota
      id: uuid('id').primaryKey(),
      note_id: uuid('note_id').references(() => notes.id, { onDelete: 'cascade' }),
      line: boolean('line').notNull().default(false),
      text: text('text').notNull(),
      at: ts('at').notNull(),
      every: integer('every'),
      unit: text('unit').$type<RepeatUnit>(),
      weekdays: jsonb('weekdays').$type<number[]>().notNull().default([]),
      from: text('from_time'),
      to: text('to_time'),
      until: date('until', { mode: 'string' }),
      alarm: boolean('alarm').notNull().default(false),
      insist: integer('insist'),
      next_at: ts('next_at'),
      due_at: ts('due_at'),
      // quando avisa de novo; o relógio do banco olha este (parado por `hold` ou concluído não conta)
      ring_at: ts('ring_at'),
      rings: integer('rings').notNull().default(0),
      done_at: ts('done_at'),
      hold: text('hold').$type<'done' | 'gone'>(),
      created_at: createdAt(),
    },
    t => [index('reminders_ring_at_idx').on(t.ring_at), index('reminders_note_id_idx').on(t.note_id)],
  )
  .enableRLS()

// Aparelhos que aceitaram receber notificação. O endereço é secreto: quem o tem, com a chave, manda avisos.
export const pushDevices = poupi
  .table('push_devices', {
    id: uuid('id').primaryKey().defaultRandom(),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    name: text('name').notNull(),
    // senha com que foi ligado: trocar a senha desliga, como derruba as sessões
    lock: text('lock').notNull(),
    sent_at: ts('sent_at'),
    error: text('error'),
    created_at: createdAt(),
  })
  .enableRLS()
