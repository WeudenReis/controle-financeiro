import { describe, expect, it } from 'vitest'
import { cleanBankDescription as clean, isOwnTransfer } from './bank-description'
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
