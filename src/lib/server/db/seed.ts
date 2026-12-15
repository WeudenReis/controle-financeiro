// Semente das categorias padrão. Roda uma vez só: depois de semeado, grava a chave
// `categories_seeded` em `settings`, então categorias que o dono apagar não voltam.
import { eq } from 'drizzle-orm'
import type { Db } from './client'
import { boardColumns, boards, categories, settings } from './schema'

const SEEDED_KEY = 'categories_seeded'

export const DEFAULT_EXPENSE_CATEGORIES: Array<[string, string]> = [
  ['Alimentação', 'ForkKnife'],
  ['Mercado', 'ShoppingCart'],
  ['Moradia', 'House'],
  ['Transporte', 'Car'],
  ['Saúde', 'FirstAidKit'],
  ['Educação', 'GraduationCap'],
  ['Lazer', 'GameController'],
  ['Vestuário', 'TShirt'],
  ['Assinaturas', 'Repeat'],
  ['Contas de casa', 'Lightning'],
  ['Compras', 'ShoppingBag'],
  ['Pix e transferências', 'ArrowsLeftRight'],
  ['Cartão de crédito', 'CreditCard'],
  ['Impostos e taxas', 'Receipt'],
  ['Juros e multas', 'Percent'],
  ['Serviços', 'Wrench'],
  ['Empréstimos', 'Bank'],
  ['Outros', 'DotsThreeCircle'],
]

export const DEFAULT_INCOME_CATEGORIES: Array<[string, string]> = [
  ['Salário', 'Briefcase'],
  ['Comissão', 'HandCoins'],
  ['Renda extra', 'Coins'],
  ['Freelance', 'Laptop'],
  ['Investimentos', 'ChartLineUp'],
  ['Reembolso', 'ArrowUDownLeft'],
  ['Pix e transferências', 'ArrowsLeftRight'],
  ['Compras', 'ShoppingBag'],
  ['Outros', 'DotsThreeCircle'],
]

// Devolve true quando semeou agora, false quando já estava semeado.
export async function seedDefaultCategories(db: Db): Promise<boolean> {
  const done = await db.select().from(settings).where(eq(settings.key, SEEDED_KEY))
  if (done.length > 0) return false
  const rows = [
    ...DEFAULT_EXPENSE_CATEGORIES.map(([name, icon]) => ({ name, icon, type: 'despesa' as const, is_default: true })),
    ...DEFAULT_INCOME_CATEGORIES.map(([name, icon]) => ({ name, icon, type: 'receita' as const, is_default: true })),
  ]
  await db.insert(categories).values(rows).onConflictDoNothing()
  await db.insert(settings).values({ key: SEEDED_KEY, value: true }).onConflictDoNothing()
  return true
}

// Quadro inicial "Meus planos" (só se ainda não existir nenhum quadro).
export async function seedDefaultBoard(db: Db): Promise<boolean> {
  const existing = await db.select({ id: boards.id }).from(boards).limit(1)
  if (existing.length > 0) return false
  const [board] = await db.insert(boards).values({ name: 'Meus planos', position: 0 }).returning({ id: boards.id })
  await db
    .insert(boardColumns)
    .values(['Ideias', 'A fazer', 'Em andamento', 'Feito'].map((name, i) => ({ board_id: board.id, name, position: i })))
  return true
}

export async function seedDefaults(db: Db): Promise<void> {
  await seedDefaultCategories(db)
  await seedDefaultBoard(db)
}
