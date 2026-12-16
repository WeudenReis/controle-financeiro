#!/usr/bin/env node
// Pluggy simulado: imita a API da Pluggy (api.pluggy.ai) com dados INVENTADOS,
// para testar a importação e para validar as telas sem chave real nem extrato real.
//
// Formato conferido na documentação (docs.pluggy.ai) em 15/12/2026:
// - POST /auth -> { apiKey }; demais rotas exigem o cabeçalho X-API-KEY
// - GET /v2/transactions?accountId=&dateFrom=&dateTo=&after= -> { results, next }
//   `next` é a query string pronta da próxima página (ou null)
// - `date` vem como meia-noite UTC representando só o dia; alguns conectores mandam a hora real
// - `type` normalizado: compra no cartão = DEBIT, pagamento da fatura = CREDIT
// - conta de cartão: valor positivo = compra, negativo = pagamento/estorno
// - conta bancária: valor negativo = saiu, positivo = entrou
// - agendado = status PENDING com data no futuro
// Os ids de categoria são fictícios, menos 01000000, 01010000, 05000000, 05080000 e 19050000
// (os únicos que a documentação mostra). Quem classifica deve se guiar pelo nome.
//
// Uso: node tests/pluggy-simulado.mjs [porta]      (padrão 4545)
// Em teste: import { criarPluggySimulado } from '../tests/pluggy-simulado.mjs'

import http from 'node:http'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const API_KEY = 'chave-simulada'

// ── utilidades ──────────────────────────────────────────────────────────────
function prng(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hojeBR(agora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora)
}

const pad = (n) => String(n).padStart(2, '0')

function mesMais(mes, n) {
  const [y, m] = mes.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`
}

function diasNoMes(mes) {
  const [y, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

function dia(mes, d) {
  return `${mes}-${pad(Math.min(d, diasNoMes(mes)))}`
}

function maisDias(data, n) {
  const [y, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10)
}

function idDe(...partes) {
  const h = createHash('sha1').update(partes.join('|')).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`
}

const c2 = (v) => Math.round(v * 100) / 100

// ── categorias ──────────────────────────────────────────────────────────────
const CATEGORIAS = [
  ['01000000', 'Income', 'Renda', null],
  ['01010000', 'Salary', 'Salário', '01000000'],
  ['01050000', 'Non-recurring income', 'Renda não recorrente', '01000000'],
  ['03000000', 'Investments', 'Investimentos', null],
  ['03020000', 'Fixed income', 'Renda fixa', '03000000'],
  ['04000000', 'Same person transfer', 'Transferência mesma titularidade', null],
  ['04020000', 'Same person transfer - PIX', 'Transferência mesma titularidade - PIX', '04000000'],
  ['05000000', 'Transfers', 'Transferências', null],
  ['05010000', 'Transfer - Bank slip', 'Transferência - Boleto', '05000000'],
  ['05070000', 'Transfer - PIX', 'Transferência - PIX', '05000000'],
  ['05080000', 'Transfer - TED', 'Transferencia - TED', '05000000'],
  ['05100000', 'Credit card payment', 'Pagamento de cartão de crédito', '05000000'],
  ['07010001', 'Internet', 'Internet', '07010000'],
  ['07030001', 'Gyms and fitness centers', 'Academias e centros de fitness', '07030000'],
  ['08010000', 'Online shopping', 'Compras online', '08000000'],
  ['08020000', 'Electronics', 'Eletrônicos', '08000000'],
  ['09020000', 'Video streaming', 'Streaming de vídeo', '09000000'],
  ['09030000', 'Music streaming', 'Streaming de música', '09000000'],
  ['10000000', 'Groceries', 'Supermercado', null],
  ['11010000', 'Eating out', 'Restaurantes', '11000000'],
  ['11020000', 'Food delivery', 'Delivery de comida', '11000000'],
  ['16010000', 'Account fees', 'Tarifas de conta', '16000000'],
  ['17010000', 'Rent', 'Aluguel', '17000000'],
  ['17040001', 'Water', 'Água', '17040000'],
  ['17040002', 'Electricity', 'Energia elétrica', '17040000'],
  ['18020000', 'Pharmacy', 'Farmácia', '18000000'],
  ['19050000', 'Taxi and ride-hailing', 'Táxi e transporte por aplicativo', '19000000'],
  ['19040001', 'Gas stations', 'Postos de combustível', '19040000'],
].map(([id, description, descriptionTranslated, parentId]) => ({ id, description, descriptionTranslated, parentId, parentDescription: null }))

const idCategoria = (nome) => CATEGORIAS.find((c) => c.description === nome)?.id ?? null

// ── dados ───────────────────────────────────────────────────────────────────
const CONTAS = {
  'item-nubank': [
    { id: 'acc-nubank-conta', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta Nubank', marketingName: 'Conta do Nubank', number: '0001/1234567-8' },
    { id: 'acc-nubank-cartao', type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'Cartão Nubank', marketingName: 'Nubank Mastercard', number: '5678' },
  ],
  'item-itau': [
    { id: 'acc-itau-cc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta Corrente Itaú', marketingName: 'Itaú Uniclass', number: '1234/56789-0' },
  ],
}

function gerarDados(hoje) {
  const rnd = prng(20261215)
  const entre = (a, b) => c2(a + rnd() * (b - a))
  const mesAtual = hoje.slice(0, 7)
  const txs = []
  const seq = new Map()

  // valor: sempre positivo aqui; o sinal sai da conta e do sentido
  function tx(accountId, data, descricao, valor, sentido, categoria, extra = {}) {
    if (data > hoje && !extra.agendado) return null
    const conta = Object.values(CONTAS).flat().find((a) => a.id === accountId)
    const chave = `${accountId}|${data}|${descricao}`
    const n = (seq.get(chave) || 0) + 1
    seq.set(chave, n)
    const cartao = conta.type === 'CREDIT'
    const saiu = sentido === 'DEBIT'
    // cartão: compra positiva, pagamento/estorno negativo; conta: saída negativa, entrada positiva
    const amount = cartao ? (saiu ? valor : -valor) : (saiu ? -valor : valor)
    const t = {
      id: idDe(chave, n),
      description: descricao,
      descriptionRaw: descricao,
      currencyCode: 'BRL',
      amount: c2(amount),
      date: extra.iso || `${data}T00:00:00.000Z`,
      balance: null,
      category: categoria,
      categoryId: idCategoria(categoria),
      accountId,
      providerCode: null,
      status: extra.pendente || extra.agendado ? 'PENDING' : 'POSTED',
      paymentData: null,
      type: sentido,
      merchant: extra.merchant ? { name: extra.merchant, businessName: extra.merchant } : null,
      createdAt: `${data}T12:00:00.000Z`,
      updatedAt: `${data}T12:00:00.000Z`,
    }
    if (extra.parcela) {
      t.creditCardMetadata = {
        installmentNumber: extra.parcela[0],
        totalInstallments: extra.parcela[1],
        totalAmount: c2(valor * extra.parcela[1]),
        purchaseDate: `${extra.parcela[2]}T00:00:00.000Z`,
        paymentType: 'INSTALLMENT',
        cardNumber: '5678',
      }
    } else if (cartao && saiu) {
      t.creditCardMetadata = { paymentType: 'SINGLE', cardNumber: '5678' }
    }
    txs.push(t)
    return t
  }

  const NU = 'acc-nubank-conta', CARTAO = 'acc-nubank-cartao', ITAU = 'acc-itau-cc'
  const comprasPorMes = new Map()
  const compra = (data, desc, valor, cat, extra) => {
    const t = tx(CARTAO, data, desc, valor, 'DEBIT', cat, extra)
    if (t) comprasPorMes.set(data.slice(0, 7), c2((comprasPorMes.get(data.slice(0, 7)) || 0) + valor))
    return t
  }

  for (let k = -6; k <= 0; k++) {
    const mes = mesMais(mesAtual, k)

    // ── Itaú: salário, contas de casa, transferência própria, investimento ──
    tx(ITAU, dia(mes, 5 + Math.floor(rnd() * 3)), 'PAGTO SALARIO EMPRESA MODELO LTDA', entre(6150, 6320), 'CREDIT', 'Salary')
    tx(ITAU, dia(mes, 2), 'TARIFA PACOTE SERVICOS', 29.9, 'DEBIT', 'Account fees')
    tx(ITAU, dia(mes, 10), 'PAGTO BOLETO IMOBILIARIA CENTRAL ALUGUEL', 1850, 'DEBIT', 'Rent')
    tx(ITAU, dia(mes, 12), 'DEBITO AUTOMATICO VIVO FIBRA', 119.9, 'DEBIT', 'Internet')
    tx(ITAU, dia(mes, 14 + Math.floor(rnd() * 3)), 'DEBITO AUTOMATICO EQUATORIAL GOIAS ENERGIA', entre(180, 290), 'DEBIT', 'Electricity')
    tx(ITAU, dia(mes, 18), 'DEBITO AUTOMATICO SANEAGO', entre(85, 120), 'DEBIT', 'Water')
    tx(ITAU, dia(mes, 8), 'PIX ENVIADO MESMA TITULARIDADE NU PAGAMENTOS', 1500, 'DEBIT', 'Same person transfer - PIX')
    tx(NU, dia(mes, 8), 'TRANSFERENCIA RECEBIDA PIX MESMA TITULARIDADE', 1500, 'CREDIT', 'Same person transfer - PIX')
    if (k === -5 || k === -3 || k === -1) tx(ITAU, dia(mes, 9), 'APLICACAO CDB DI', 500, 'DEBIT', 'Fixed income')
    if (k === -4) tx(ITAU, dia(mes, 22), 'PIX RECEBIDO JOAO PEREIRA', 800, 'CREDIT', 'Transfer - PIX')
    if (k === -1) tx(ITAU, dia(mes, 14), 'PIX RECEBIDO MARIA SOUZA', 1200, 'CREDIT', 'Transfer - PIX')
    if (k === 0) tx(ITAU, dia(mes, 3), 'PIX RECEBIDO CARLOS LIMA', 450, 'CREDIT', 'Transfer - PIX')

    // ── Nubank conta: Pix para pessoas ──
    const nomes = ['ANA BEATRIZ', 'PEDRO HENRIQUE', 'LUCAS ALMEIDA', 'BARBEARIA DO ZE']
    for (let i = 0; i < 2; i++) {
      tx(NU, dia(mes, 4 + Math.floor(rnd() * 22)), `PIX ENVIADO ${nomes[Math.floor(rnd() * nomes.length)]}`, entre(20, 150), 'DEBIT', 'Transfer - PIX')
    }

    // ── Cartão: assinaturas ──
    compra(dia(mes, 3), 'NETFLIX.COM', 55.9, 'Video streaming', { merchant: 'Netflix' })
    compra(dia(mes, 17), 'SPOTIFY', k >= -1 ? 23.9 : 21.9, 'Music streaming', { merchant: 'Spotify' })
    compra(dia(mes, 25), 'AMAZON PRIME BR', 19.9, 'Online shopping', { merchant: 'Amazon Prime' })
    if (k <= -4) compra(dia(mes, 20), 'SMARTFIT ACADEMIA', 119.9, 'Gyms and fitness centers', { merchant: 'Smart Fit' })

    // ── Cartão: hábitos (várias vezes por mês) ──
    for (let i = 0; i < 5; i++) compra(dia(mes, 2 + i * 6), rnd() < 0.6 ? 'SUPERMERCADO BRETAS' : 'ATACADAO GOIANIA', entre(80, 420), 'Groceries')
    for (let i = 0; i < 6; i++) compra(dia(mes, 1 + Math.floor(rnd() * 27)), rnd() < 0.5 ? 'IFD*IFOOD CLUB' : 'IFOOD *RESTAURANTE SABOR', entre(25, 90), 'Food delivery')
    for (let i = 0; i < 7; i++) compra(dia(mes, 1 + Math.floor(rnd() * 27)), rnd() < 0.5 ? 'UBER *TRIP' : 'UBER *TRIP HELP.UBER.COM', entre(9, 38), 'Taxi and ride-hailing')
    for (let i = 0; i < 2; i++) compra(dia(mes, 6 + i * 13), 'POSTO SHELL AV T63', entre(120, 220), 'Gas stations')
    compra(dia(mes, 11 + Math.floor(rnd() * 10)), 'DROGASIL 1234', entre(30, 140), 'Pharmacy')
    for (let i = 0; i < 2; i++) compra(dia(mes, 7 + i * 14), rnd() < 0.5 ? 'OUTBACK STEAKHOUSE' : 'COCO BAMBU', entre(90, 260), 'Eating out')

    // ── Cartão: parcelados ──
    const nMagalu = k + 6 // começou há 5 meses: parcelas 1..6
    if (nMagalu >= 1) compra(dia(mes, 14), `MAGAZINE LUIZA PARC ${pad(nMagalu)}/10`, 249.9, 'Electronics', { parcela: [nMagalu, 10, dia(mesMais(mesAtual, -5), 14)], merchant: 'Magazine Luiza' })
    const nBahia = k + 7 // começou há 6 meses, 3 parcelas: já acabou
    if (nBahia >= 1 && nBahia <= 3) compra(dia(mes, 9), `CASAS BAHIA ${nBahia}/3`, 133.3, 'Online shopping', { parcela: [nBahia, 3, dia(mesMais(mesAtual, -6), 9)], merchant: 'Casas Bahia' })

    // ── estorno e compra de madrugada (hora real: 22h30 de Brasília é 01h30 UTC do dia seguinte) ──
    if (k === -2) tx(CARTAO, dia(mes, 21), 'ESTORNO AMAZON MARKETPLACE', 89.9, 'CREDIT', 'Online shopping')
    if (k === -1) {
      const d = dia(mes, 19)
      compra(d, 'BAR DO ALEMAO', 74.5, 'Eating out', { iso: `${maisDias(d, 1)}T01:30:00.000Z` })
    }

    // ── pagamento da fatura do mês anterior (sai da conta, entra no cartão) ──
    const faturaAnterior = comprasPorMes.get(mesMais(mes, -1))
    if (faturaAnterior) {
      tx(NU, dia(mes, 12), 'PAGAMENTO DE FATURA', faturaAnterior, 'DEBIT', 'Credit card payment')
      tx(CARTAO, dia(mes, 12), 'PAGAMENTO RECEBIDO', faturaAnterior, 'CREDIT', 'Credit card payment')
    }
  }

  // compra pendente de hoje e aluguel agendado (se ainda não venceu neste mês)
  tx(CARTAO, hoje, 'PADARIA PAO DOURADO', 18.5, 'DEBIT', 'Eating out', { pendente: true })
  const proximoAluguel = dia(mesAtual, 10) > hoje ? dia(mesAtual, 10) : dia(mesMais(mesAtual, 1), 10)
  tx(ITAU, proximoAluguel, 'PAGTO BOLETO IMOBILIARIA CENTRAL ALUGUEL', 1850, 'DEBIT', 'Rent', { agendado: true })

  const faturaAberta = comprasPorMes.get(mesAtual) || 0
  const saldos = { 'acc-nubank-conta': 3482.17, 'acc-nubank-cartao': c2(faturaAberta), 'acc-itau-cc': 12350.4 }
  return { txs, saldos }
}

// ── servidor ────────────────────────────────────────────────────────────────
export function criarPluggySimulado(opcoes = {}) {
  const estado = {
    hoje: opcoes.hoje || hojeBR(),
    tamanhoPagina: opcoes.tamanhoPagina || 200,
    loginError: new Set(),   // itemIds com consentimento vencido
    semPendentes: false,     // true = os pendentes "somem" (viraram outra coisa no banco)
    extras: [],              // transações acrescentadas por teste
    reconectado: null,       // { de, para }: banco reconectado com itemId e ids novos (o antigo fica vencido)
    chamadas: {},            // contagem por rota
    lido: null,              // hora (ISO) da última leitura do banco; null = agora mesmo
    saldos: {},              // saldo trocado por teste, por conta
  }
  let dados = gerarDados(estado.hoje)

  function json(res, status, corpo) {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(corpo))
  }

  async function lerCorpo(req) {
    const partes = []
    for await (const p of req) partes.push(p)
    if (!partes.length) return {}
    try { return JSON.parse(Buffer.concat(partes).toString('utf8')) } catch { return {} }
  }

  // traduz os ids de um banco reconectado para os originais (os novos terminam em "-novo")
  const origem = (id) => (estado.reconectado && id === estado.reconectado.para ? estado.reconectado.de : id)
  const contasDe = (id) => {
    const lista = CONTAS[origem(id)] || []
    return origem(id) === id ? lista : lista.map((a) => ({ ...a, id: `${a.id}-novo` }))
  }

  function item(id) {
    if (!CONTAS[origem(id)]) return null
    if (estado.reconectado?.de === id) estado.loginError.add(id)
    return {
      id,
      status: estado.loginError.has(id) ? 'LOGIN_ERROR' : 'UPDATED',
      executionStatus: estado.loginError.has(id) ? 'INVALID_CREDENTIALS' : 'SUCCESS',
      connector: { id: 200, name: 'MeuPluggy' },
      createdAt: '2026-07-01T12:00:00.000Z',
      lastUpdatedAt: estado.lido ?? new Date().toISOString(),
      nextAutoSyncAt: new Date(Date.parse(estado.lido ?? new Date().toISOString()) + 24 * 3600_000).toISOString(),
    }
  }

  function conta(a, itemId) {
    const base = { ...a, itemId, balance: estado.saldos[a.id] ?? dados.saldos[a.id.replace(/-novo$/, '')] ?? 0, currencyCode: 'BRL', owner: 'TITULAR SIMULADO' }
    if (a.type === 'CREDIT') {
      base.creditData = { brand: 'MASTERCARD', level: 'GOLD', creditLimit: 8000, availableCreditLimit: c2(8000 - base.balance), balanceCloseDate: null, balanceDueDate: null }
      base.bankData = null
    } else {
      base.bankData = { transferNumber: a.number, closingBalance: base.balance }
      base.creditData = null
    }
    return base
  }

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://simulado')
    const rota = `${req.method} ${url.pathname.replace(/\/items\/[^/]+/, '/items/:id')}`
    estado.chamadas[rota] = (estado.chamadas[rota] || 0) + 1

    try {
      if (url.pathname === '/saude') return json(res, 200, { ok: true, hoje: estado.hoje })

      // ── controle dos testes ──
      if (url.pathname === '/_controle') {
        if (req.method === 'POST') {
          const c = await lerCorpo(req)
          if (c.reset) { estado.loginError.clear(); estado.semPendentes = false; estado.reconectado = null; estado.extras = []; estado.chamadas = {}; estado.lido = null; estado.saldos = {}; dados = gerarDados(estado.hoje) }
          if (c.hoje) { estado.hoje = c.hoje; dados = gerarDados(estado.hoje) }
          if (Array.isArray(c.loginError)) estado.loginError = new Set(c.loginError)
          if (typeof c.semPendentes === 'boolean') estado.semPendentes = c.semPendentes
          if (typeof c.tamanhoPagina === 'number') estado.tamanhoPagina = c.tamanhoPagina
          if (typeof c.lido === 'string') estado.lido = c.lido
          if (c.saldos) Object.assign(estado.saldos, c.saldos)
          if (c.reconectado) estado.reconectado = c.reconectado
          if (Array.isArray(c.extras)) estado.extras.push(...c.extras)
        }
        return json(res, 200, { hoje: estado.hoje, loginError: [...estado.loginError], semPendentes: estado.semPendentes, extras: estado.extras.length, chamadas: estado.chamadas, total: dados.txs.length })
      }

      if (req.method === 'POST' && url.pathname === '/auth') {
        const c = await lerCorpo(req)
        if (!c.clientId || !c.clientSecret) return json(res, 401, { code: 401, message: 'Client keys are invalid' })
        return json(res, 200, { apiKey: API_KEY })
      }

      if (req.headers['x-api-key'] !== API_KEY) return json(res, 401, { code: 401, message: 'Missing or invalid authorization token' })

      if (req.method === 'POST' && url.pathname === '/connect_token') return json(res, 200, { accessToken: 'token-de-conexao-simulado' })

      if (url.pathname === '/categories') return json(res, 200, { total: CATEGORIAS.length, results: CATEGORIAS })

      const mItem = url.pathname.match(/^\/items\/([^/]+)$/)
      if (mItem) {
        const it = item(decodeURIComponent(mItem[1]))
        if (!it) return json(res, 404, { code: 404, message: 'item not found' })
        return json(res, 200, it)
      }

      if (url.pathname === '/accounts') {
        const itemId = url.searchParams.get('itemId')
        const lista = contasDe(itemId).map((a) => conta(a, itemId))
        return json(res, 200, { total: lista.length, totalPages: 1, page: 1, results: lista })
      }

      if (url.pathname === '/investments') {
        const nu = origem(url.searchParams.get('itemId')) === 'item-nubank'
        const inv = (balance, status) => ({ id: idDe('inv', balance), name: 'CDB - BANCO MODELO', type: 'FIXED_INCOME', subtype: 'CDB', balance, status })
        return json(res, 200, { total: nu ? 3 : 0, results: nu ? [inv(1250.35, 'ACTIVE'), inv(300, 'ACTIVE'), inv(0, 'TOTAL_WITHDRAWAL')] : [] })
      }

      if (url.pathname === '/v2/transactions') {
        const accountId = url.searchParams.get('accountId')
        if (!accountId) return json(res, 400, { code: 400, message: 'accountId is required' })
        const de = url.searchParams.get('dateFrom')
        const ate = url.searchParams.get('dateTo')
        const real = accountId.replace(/-novo$/, '')
        let lista = [...dados.txs, ...estado.extras].filter((t) => t.accountId === real)
        if (real !== accountId) lista = lista.map((t) => ({ ...t, id: `${t.id}-novo`, accountId }))
        if (estado.semPendentes) lista = lista.filter((t) => t.status !== 'PENDING')
        if (de) lista = lista.filter((t) => t.date.slice(0, 10) >= de.slice(0, 10))
        if (ate) lista = lista.filter((t) => t.date.slice(0, 10) <= ate.slice(0, 10))
        lista.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? -1 : 1))
        const after = url.searchParams.get('after')
        const inicio = after ? Number(Buffer.from(after, 'base64').toString('utf8')) || 0 : 0
        const pagina = lista.slice(inicio, inicio + estado.tamanhoPagina)
        const fim = inicio + estado.tamanhoPagina
        let next = null
        if (fim < lista.length) {
          const q = new URLSearchParams({ accountId })
          if (de) q.set('dateFrom', de)
          if (ate) q.set('dateTo', ate)
          q.set('after', Buffer.from(String(fim)).toString('base64'))
          next = `?${q.toString()}`
        }
        return json(res, 200, { results: pagina, next })
      }

      // a rota antiga foi desligada pela Pluggy (deu 410 em julho/2026)
      if (url.pathname === '/transactions') return json(res, 410, { code: 410, message: 'Gone. Use /v2/transactions' })

      return json(res, 404, { code: 404, message: 'not found' })
    } catch (e) {
      return json(res, 500, { code: 500, message: String(e?.message || e) })
    }
  })

  return {
    servidor,
    estado,
    get transacoes() { return dados.txs },
    get saldos() { return dados.saldos },
    ouvir(porta = 0) {
      return new Promise((resolve) => servidor.listen(porta, '127.0.0.1', () => resolve(servidor.address().port)))
    },
    fechar() {
      return new Promise((resolve) => servidor.close(() => resolve()))
    },
  }
}

// Rodado direto pela linha de comando
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const porta = Number(process.argv[2] || 4545)
  const sim = criarPluggySimulado()
  sim.ouvir(porta).then((p) => {
    console.log(`Pluggy simulado em http://127.0.0.1:${p} (${sim.transacoes.length} transações inventadas, hoje = ${sim.estado.hoje})`)
  })
}
