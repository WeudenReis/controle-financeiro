// Leva a categoria que a Pluggy informa (texto em inglês, da árvore pública de categorias)
// para uma das categorias padrão do app. Sem isso os lançamentos do banco chegam com nomes
// que não existem na lista do dono ("Supermercado", "Restaurantes") e ficam sem ícone.
// A árvore usada está em docs.pluggy.ai (guia "Transaction categorization"). Guiamos pelo
// NOME, porque a documentação pública não mostra os ids.
import type { TransactionType } from '@/types/finance'

const EXPENSE: Record<string, string> = {
  // mercado e comida
  groceries: 'Mercado',
  'food and drinks': 'Alimentação',
  'eating out': 'Alimentação',
  'food delivery': 'Alimentação',
  // moradia
  housing: 'Moradia',
  rent: 'Moradia',
  houseware: 'Moradia',
  'real estate financing': 'Moradia',
  'home insurance': 'Moradia',
  // contas de casa
  utilities: 'Contas de casa',
  water: 'Contas de casa',
  electricity: 'Contas de casa',
  gas: 'Contas de casa',
  telecommunications: 'Contas de casa',
  internet: 'Contas de casa',
  mobile: 'Contas de casa',
  tv: 'Contas de casa',
  // transporte
  transportation: 'Transporte',
  'taxi and ride-hailing': 'Transporte',
  'public transportation': 'Transporte',
  'car rental': 'Transporte',
  bicycle: 'Transporte',
  automotive: 'Transporte',
  'gas stations': 'Transporte',
  parking: 'Transporte',
  'tolls and in-vehicle payment': 'Transporte',
  'vehicle maintenance': 'Transporte',
  'vehicle financing': 'Transporte',
  'vehicle insurance': 'Transporte',
  // saúde
  healthcare: 'Saúde',
  dentist: 'Saúde',
  pharmacy: 'Saúde',
  optometry: 'Saúde',
  'hospital clinics and labs': 'Saúde',
  'health insurance': 'Saúde',
  'wellness and fitness': 'Saúde',
  'gyms and fitness centers': 'Saúde',
  'sports practice': 'Saúde',
  wellness: 'Saúde',
  // educação
  education: 'Educação',
  'online courses': 'Educação',
  university: 'Educação',
  school: 'Educação',
  kindergarten: 'Educação',
  'student loan': 'Educação',
  bookstore: 'Educação',
  // lazer
  leisure: 'Lazer',
  tickets: 'Lazer',
  'stadiums and arenas': 'Lazer',
  'landmarks and museums': 'Lazer',
  'cinema, theater and concerts': 'Lazer',
  travel: 'Lazer',
  'airport and airlines': 'Lazer',
  accommodation: 'Lazer',
  accomodation: 'Lazer',
  'mileage programs': 'Lazer',
  'bus tickets': 'Lazer',
  gambling: 'Lazer',
  lottery: 'Lazer',
  'online bet': 'Lazer',
  'sports goods': 'Lazer',
  'kids and toys': 'Lazer',
  // roupa
  clothing: 'Vestuário',
  // assinaturas digitais
  'digital services': 'Assinaturas',
  gaming: 'Assinaturas',
  'video streaming': 'Assinaturas',
  'music streaming': 'Assinaturas',
  // compras
  shopping: 'Compras',
  'online shopping': 'Compras',
  electronics: 'Compras',
  'pet supplies and vet': 'Compras',
  'office supplies': 'Compras',
  // cartão
  'credit card payment': 'Cartão de crédito',
  // impostos, tarifas e juros
  taxes: 'Impostos e taxas',
  'income taxes': 'Impostos e taxas',
  'taxes on investments': 'Impostos e taxas',
  'tax on financial operations': 'Impostos e taxas',
  'urban land and building tax': 'Impostos e taxas',
  'vehicle ownership taxes and fees': 'Impostos e taxas',
  'traffic tickets': 'Impostos e taxas',
  'bank fees': 'Impostos e taxas',
  'account fees': 'Impostos e taxas',
  'wire transfer fees and atm fees': 'Impostos e taxas',
  'credit card fees': 'Impostos e taxas',
  'late payment and overdraft costs': 'Juros e multas',
  'interests charged': 'Juros e multas',
  // serviços e crédito
  services: 'Serviços',
  'loans and financing': 'Empréstimos',
  loans: 'Empréstimos',
  financing: 'Empréstimos',
}

const INCOME: Record<string, string> = {
  salary: 'Salário',
  'salary/pro-labore': 'Salário',
  retirement: 'Salário',
  income: 'Renda extra',
  'non-recurring income': 'Renda extra',
  'entrepreneurial activities': 'Renda extra',
  'government aid': 'Renda extra',
  investments: 'Investimentos',
  'automatic investment': 'Investimentos',
  'fixed income': 'Investimentos',
  'mutual funds': 'Investimentos',
  'variable income': 'Investimentos',
  margin: 'Investimentos',
  'proceeds interests and dividends': 'Investimentos',
  pension: 'Investimentos',
  cashback: 'Reembolso',
}

// Pix, TED, boleto e afins: o banco só sabe que foi uma transferência, não para quê.
function isTransfer(key: string): boolean {
  return (
    key === 'transfers' ||
    key.startsWith('transfer -') ||
    key === 'third-party transfers' ||
    key.startsWith('same person transfer') ||
    key === 'pix' ||
    key === 'ted' ||
    key === 'doc' ||
    key === 'bank slip' ||
    key === 'debt card'
  )
}

// Devolve o nome da categoria padrão do app, ou null quando a categoria da Pluggy
// não está na árvore conhecida (quem chama decide o que usar no lugar).
export function mapPluggyCategory(pluggyCategory: string | null | undefined, type: TransactionType): string | null {
  const key = String(pluggyCategory || '').trim().toLowerCase()
  if (!key) return null
  const own = type === 'despesa' ? EXPENSE[key] : INCOME[key]
  if (own) return own
  if (isTransfer(key)) return 'Pix e transferências'
  // estorno de compra chega como entrada com a categoria da compra: fica com a categoria de gasto
  if (type === 'receita' && EXPENSE[key]) return EXPENSE[key]
  return null
}
