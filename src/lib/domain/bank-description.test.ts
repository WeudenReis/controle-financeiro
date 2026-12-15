import { describe, expect, it } from 'vitest'
import { cleanBankDescription as clean, creditFundedOutflows, isOwnName, isOwnTransfer, prettyBankText } from './bank-description'
import { normalizeDescription as key } from './normalize'

// nomes e documentos inventados
const owner = { names: ['Teodoro dos Anjos Ribeiro Salgado'], documents: ['111.222.333-96'] }

describe('cleanBankDescription', () => {
  it('Banco do Brasil', () => {
    expect(clean('Pix - Enviado 14/12 12:44 MARIA APARECIDA S')).toBe('Pix para Maria Aparecida S')
    expect(clean('Pix - Recebido 13/12 20:12 00055566677788 Jo')).toBe('Pix de documento final 7788')
    expect(clean('Pix - Recebido 07/12 21:16 00055566677788')).toBe('Pix de documento final 7788')
    expect(clean('Pix - Recebido 07/12 21:16')).toBe('Pix recebido')
  })
  it('Nubank', () => {
    expect(clean('Transferência enviada pelo Pix|MERCADINHO DO BAIRRO')).toBe('Pix para Mercadinho do Bairro')
    expect(clean('Transferência enviada|DIVINA DE SOUZA M')).toBe('Transferência para Divina de Souza M')
    expect(clean('Transferência Recebida|JOAO P SILVA')).toBe('Transferência de Joao P Silva')
  })
  it('transferência de empresa e boleto no Banco do Brasil', () => {
    expect(clean('TRANSF RECEBIDA 05/12 EMPRESA MODELO LTDA')).toBe('Transferência de Empresa Modelo LTDA')
    expect(clean('Transferência recebida 05/12 08:10 EMPRESA MODELO LTDA')).toBe('Transferência de Empresa Modelo LTDA')
    expect(clean('PAG BOLETO      ADM CARTAO DE CRED LOJA AZUL LTDA')).toBe('Boleto Adm Cartao de Cred Loja Azul LTDA')
    expect(key(clean('PAG BOLETO      LOJA AZUL LTDA'))).toBe(key(clean('Pagamento de Boleto LOJA AZUL LTDA')))
  })
  it('depósito em dinheiro vira um texto só, seja qual for o caixa', () => {
    for (const d of ['DEP DIN ATM 12/11 12:30 AGENCIA CENTRO', 'DEP DIN ATM 18/09 17:00 SHOPPING NORTE', 'Depósito em dinheiro']) {
      expect(clean(d)).toBe('Depósito em dinheiro')
      expect(key(clean(d))).toBe('DEPOSITO EM DINHEIRO')
    }
    expect(clean('DEPOSITO JUDICIAL')).toBe('DEPOSITO JUDICIAL')
  })
  it('não mexe no que não conhece', () => {
    expect(clean('Resgate RDB')).toBe('Resgate RDB')
    expect(clean('NETFLIX.COM')).toBe('NETFLIX.COM')
  })
})

describe('isOwnTransfer', () => {
  it('reconhece o dono com nome cortado ou abreviado, nos dois bancos', () => {
    expect(isOwnTransfer('Transferência enviada pelo Pix|Teodoro dos Anjos', owner)).toBe(true)
    expect(isOwnTransfer('Transferência Recebida|TEODORO A RIBEIRO SAL', owner)).toBe(true)
    expect(isOwnTransfer('Pix - Enviado 14/12 12:44 TEODORO DOS ANJ', owner)).toBe(true)
  })
  it('reconhece pelo documento, com ou sem zeros à esquerda', () => {
    expect(isOwnTransfer('Pix - Recebido 13/12 20:12 00011122233396 Te', owner)).toBe(true)
    expect(isOwnTransfer('Pix - Recebido 13/12 20:12 00055566677788 Jo', owner)).toBe(false)
  })
  it('xará, só o primeiro nome, ou compra não é o dono', () => {
    expect(isOwnTransfer('Transferência enviada pelo Pix|Teodoro Martins', owner)).toBe(false)
    expect(isOwnTransfer('Transferência enviada pelo Pix|Teodoro', owner)).toBe(false)
    expect(isOwnTransfer('TEODORO DOS ANJOS LANCHES', owner)).toBe(false)
    expect(isOwnTransfer('Transferência enviada pelo Pix|Teodoro dos Anjos', { names: [], documents: [] })).toBe(false)
  })
})

describe('chave de agrupamento com os textos limpos', () => {
  it('a mesma pessoa cai no mesmo grupo em dias e bancos diferentes', () => {
    const a = key(clean('Pix - Enviado 14/12 12:44 MARIA APARECIDA S'))
    expect(a).toBe('MARIA APARECIDA S')
    expect(key(clean('Pix - Enviado 08/12 09:03 Maria Aparecida S'))).toBe(a)
    expect(key(clean('Transferência enviada pelo Pix|Maria Aparecida S'))).toBe(a)
  })
  it('documentos diferentes não se misturam', () => {
    expect(key('Pix de documento final 7788')).toBe('DOCUMENTO FINAL 7788')
    expect(key('Pix de documento final 1234')).not.toBe(key('Pix de documento final 7788'))
  })
})

describe('Pix no crédito', () => {
  const t = (description: string, type: 'receita' | 'despesa', amount_cents: number, date: string) => ({ description, type, amount_cents, date })
  const add = 'Valor adicionado na conta por cartão de crédito | Valor adicionado para Pix no Crédito'

  it('a saída da conta paga com o cartão é marcada, uma para cada entrada', () => {
    const txs = [
      t(add, 'receita', 5000, '2026-08-15'),
      t('Pix para Mercado Azul', 'despesa', 5000, '2026-08-15'),
      t('Pix para Mercado Azul', 'despesa', 5000, '2026-08-16'),
      t('Pix para Outra Pessoa', 'despesa', 4000, '2026-08-15'),
      t(add, 'receita', 900, '2026-08-20'),
      t('Pix para Alguém', 'despesa', 900, '2026-08-25'),
    ]
    expect(Array.from(creditFundedOutflows(txs))).toEqual([txs[1]])
  })
  it('entrada comum não marca nada', () => {
    expect(creditFundedOutflows([t('Pix de Maria', 'receita', 5000, '2026-08-15'), t('Pix para Loja', 'despesa', 5000, '2026-08-15')]).size).toBe(0)
  })
  it('compra no cartão com o nome do próprio dono é transferência', () => {
    expect(isOwnName('TEODORO DOS ANJOS RIBEIRO SALGADO', owner)).toBe(true)
    expect(isOwnName('Mercado Teodoro', owner)).toBe(false)
  })
})

describe('prettyBankText', () => {
  it('tira a cara de texto de máquina', () => {
    expect(prettyBankText('DEBITO AUTOMATICO VIVO FIBRA')).toBe('Vivo Fibra')
    expect(prettyBankText('PAGTO BOLETO IMOBILIARIA CENTRAL ALUGUEL')).toBe('Imobiliaria Central Aluguel')
    expect(prettyBankText('MAGAZINE AZUL PARC 06/10')).toBe('Magazine Azul')
    expect(prettyBankText('IFD*RESTAURANTE SABOR')).toBe('Restaurante Sabor')
    expect(prettyBankText('UBER *TRIP')).toBe('Uber Trip')
    expect(prettyBankText('LOJA DE ROUPAS LTDA')).toBe('Loja de Roupas LTDA')
  })
  it('não mexe no que já está escrito normal nem em sigla curta', () => {
    expect(prettyBankText('Pix para Maria Aparecida')).toBe('Pix para Maria Aparecida')
    expect(prettyBankText('Mercado do mês')).toBe('Mercado do mês')
    expect(prettyBankText('99')).toBe('99')
  })
  it('a chave de agrupamento continua a mesma', () => {
    for (const d of ['DEBITO AUTOMATICO VIVO FIBRA', 'MAGAZINE AZUL PARC 06/10', 'UBER *TRIP', 'PAGTO BOLETO IMOBILIARIA CENTRAL']) {
      expect(key(prettyBankText(d))).toBe(key(d))
    }
  })
})
