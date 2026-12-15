import { describe, expect, it } from 'vitest'
import { normalizeDescription as n } from './normalize'

describe('normalizeDescription', () => {
  it('mesma chave para o mesmo lugar em meses diferentes', () => {
    expect(n('NETFLIX.COM 12/11')).toBe(n('Netflix.com 12/12'))
    expect(n('NETFLIX.COM 12/11')).toBe('NETFLIX.COM')
    expect(n('PIX ENVIADO JOAO DA SILVA')).toBe('JOAO DA SILVA')
    expect(n('Pix enviado João da Silva 14:35')).toBe('JOAO DA SILVA')
    expect(n('UBER *TRIP HELP.UBER.COM')).toBe(n('UBER * TRIP'))
    expect(n('UBER *TRIP HELP.UBER.COM')).toBe('UBER')
  })
  it('tira parcela, data, hora e prefixos de adquirente e meio de pagamento', () => {
    expect(n('LOJA ELETRO TUDO PARC 03/10')).toBe('LOJA ELETRO TUDO')
    expect(n('LOJA ELETRO TUDO 3/10')).toBe('LOJA ELETRO TUDO')
    expect(n('LOJA ELETRO TUDO PARCELA 3 DE 10')).toBe('LOJA ELETRO TUDO')
    expect(n('PAG*PADARIA CENTRAL')).toBe('PADARIA CENTRAL')
    expect(n('MP*MERCADOLIVRE')).toBe('MERCADOLIVRE')
    expect(n('PAGSEGURO*LANCHONETE 01/12/2026')).toBe('LANCHONETE')
    expect(n('COMPRA NO DEBITO FARMACIA SAUDE')).toBe('FARMACIA SAUDE')
    expect(n('DEBITO AUTOMATICO ENEL')).toBe('ENEL')
    expect(n('TED MARIA SOUZA')).toBe('MARIA SOUZA')
  })
  it('IFD* vira IFOOD e Uber Eats continua separado', () => {
    expect(n('IFD*RESTAURANTE SABOR 123')).toBe('IFOOD')
    expect(n('IFOOD *PIZZARIA')).toBe('IFOOD')
    expect(n('UBER EATS')).toBe('UBER EATS')
  })
  it('merchant manda', () => {
    expect(n('PAG*XYZ 123', 'Netflix')).toBe('NETFLIX')
    expect(n('qualquer coisa', '  ')).toBe('QUALQUER COISA')
  })
  it('chave nunca vazia', () => {
    expect(n('PIX')).toBe('PIX')
    expect(n('12/11')).toBe('12/11')
    expect(n('')).toBe('SEM DESCRICAO')
  })
})
