import { describe, expect, it } from 'vitest'
import { noteMath } from './note-math'

const one = (line: string) => noteMath([line])[0].result
const results = (...lines: string[]) => noteMath(lines).map((l) => l.result)
const colored = (...lines: string[]) => noteMath(lines).map((l, i) => l.names.map(([a, b]) => lines[i].slice(a, b)))

describe('conta escrita na nota', () => {
  it.each([
    ['250 + 130 =', '380'],
    ['Mercado 250 + 130,50 =', '380,5'],
    ['R$ 1.500,00 - R$ 200,10 =', 'R$ 1.299,90'],
    ['1.500 / 3 =', '500'],
    ['10.5 * 2 =', '21'],
    ['3 x 49,90 =', '149,7'],
    ['3x R$ 49,90 =', 'R$ 149,70'],
    ['2 + 3 × 4 =', '14'],
    ['(2 + 3) * 4 =', '20'],
    ['200 - 10% =', '180'],
    ['200 * 10% =', '20'],
    ['50 - 80 =', '-30'],
    ['-5 + 2 =', '-3'],
    ['0,1 + 0,2 =', '0,3'],
    ['R$ 10 - R$ 12,50 =', '-R$ 2,50'],
    ['Total (10 + 20) / 4 =', '7,5'],
    ['0.125 * 8 =', '1'],
    ['0.500 * 2 =', '1'],
    ['5% + 5% =', '10%'],
    ['200 - (5% + 5%) =', '180'],
    ['1 / 30000 =', '0,0000333'],
    ['0,1 + 0,2 - 0,3 =', '0'],
    ['Guarda-roupa 300 + 50 =', '350'],
    ['Semana 2: 100 + 50 =', '150'],
    ['22/12: 100 + 50 =', '150'],
    ['Saldo: -5 + 2 =', '-3'],
  ])('%s %s', (line, result) => expect(one(line)).toBe(result))

  // um pedaço da conta ficaria de fora: melhor nada do que um número errado
  it.each([
    'Mercado - 250 + 130 =', 'Uber - 25,90 - 14,10 =', 'Salário x 12 - 500 =', 'Frango 2 kg x 15 + 10 =', 'Luz 120 + Água 80 + 50 =', '1 500 + 200 =',
    'Tel 62 99999-8888 =', 'Dia 22/12/2026 + 3 =', '12.34,5 + 1 =', 'Extra (10 + 5 + 5 =', 'Compra 3x 20 + 5 reais =',
  ])('não arrisca: %s', (line) => expect(one(line)).toBeNull())
  it('nome que não tem valor não é pulado', () => {
    expect(results('Aluguel = 900 reais', 'Aluguel + 200 + 50 =')).toEqual([null, null])
    expect(results('Prazo = 22/12/2026', 'Prazo + 3 =', 'Volta = 22/12', 'Volta + 3 =')).toEqual([null, null, null, null])
  })

  it.each(['', '=', 'a =', '250 =', '250 + 130', '22/12/2026 =', 'Dia 22/12 =', '10 / 0 =', '5 + =', '(5 + 2 =', 'senha = 5 + 2', '1 + 1 = 2', '== =', 'a = b = c = d'])('sem resultado: %s', (line) => expect(one(line)).toBeNull())
})

describe('nomes', () => {
  it('valem em qualquer linha, também quando são definidos embaixo', () => {
    expect(results('Passagem = R$ 600', 'Hotel = 223 x Dias =', 'Dias = 6', 'Pessoas = 4', 'Total = (Passagem + Hotel) x Pessoas =')).toEqual([null, '1.338', null, null, 'R$ 7.752,00'])
  })
  it('servem para linha solta e não ligam para maiúscula', () => {
    expect(results('Venda = 3.000', 'Aluguel do mês = 900', 'Sobra venda - aluguel do mês =')).toEqual([null, null, '2.100'])
  })
  it('valem sem acento e levam a porcentagem junto', () => {
    expect(results('Venda = 3.000', 'VENDA x 12 - 500 =')).toEqual([null, '35.500'])
    expect(colored('Venda = 3.000', 'Sobra VENDA - 500 =')).toEqual([['Venda'], ['VENDA']])
    expect(results('Água = 80', 'agua x 2 =')).toEqual([null, '160'])
    expect(results('Preço = 200', 'Desconto = 10%', 'Preço - Desconto =', 'Final = Preço - Desconto =')).toEqual([null, null, '180', '180'])
  })
  it('que só diferem no acento não se misturam', () => {
    expect(results('Vovó = 50', 'Vovô = 30', 'Vovó + Vovô =', 'vovo + 1 =')).toEqual([null, null, '80', null])
  })
  it('terminado em número não vira pedaço da conta', () => {
    expect(results('Conta 2 = 100 reais', 'Conta 2 + 50 =', 'Parcela 2 = 280,00 dia 5', 'Parcela 2 x 3 =')).toEqual([null, null, null, null])
    expect(results('Conta 2 = 100', 'Conta 2 + 50 =')).toEqual([null, '150'])
  })
  it('repetido, vale o mais recente acima', () => {
    expect(results('a = 1', 'a + 1 =', 'a = 5', 'a + 1 =')).toEqual([null, '2', null, '6'])
  })
  it('que dependem deles mesmos não travam', () => {
    expect(results('a = b + 1 =', 'b = a + 1 =', 'c = c + 1 =')).toEqual([null, null, null])
  })
  it('só ganham cor quando alguma conta usa', () => {
    expect(colored('Dias = 6', 'Nota = 10', '20 x Dias =', 'Telefone = casa')).toEqual([['Dias'], [], ['Dias'], []])
  })
  it('depois de aceito o resultado, a linha continua valendo', () => {
    expect(results('Hotel = 223 x 6 = 1.338', 'Hotel / 2 =')).toEqual([null, '669'])
  })
})
