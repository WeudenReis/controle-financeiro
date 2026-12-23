import { COVERED, formatBRL } from '@/lib/domain/money'
import { cn } from '@/lib/utils'

interface MoneyProps {
  // em reais, sempre positivo (o sinal vem de `tone`)
  value: number
  // in = entrou (verde, "+"), out = saiu (vermelho, sinal de menos), none = cor do texto
  tone?: 'in' | 'out' | 'none'
  // mostra o sinal junto do valor
  signed?: boolean
  className?: string
}

export function Money({ value, tone = 'none', signed = false, className }: MoneyProps) {
  const prefix = signed ? (tone === 'in' ? '+ ' : tone === 'out' ? '− ' : '') : ''
  return (
    <span className={cn('whitespace-nowrap tabular-nums', tone === 'in' && 'text-p-in', tone === 'out' && 'text-p-out', className)}>
      {prefix}
      {formatBRL(value)}
    </span>
  )
}

// Dinheiro de manchete: o "R$" e os centavos menores deixam o valor grande caber e ser lido de longe.
// O texto continua inteiro ("R$ 1.234,56") para quem ouve ou copia.
export function BigMoney({ value, className }: { value: number; className?: string }) {
  const text = formatBRL(value)
  if (text === COVERED)
    return (
      <span className={cn('whitespace-nowrap', className)}>
        <span className="text-[0.5em]">R$ </span>
        <span aria-label="valor escondido" role="img" className="relative top-[0.16em] tracking-[-0.04em]">
          ••••
        </span>
      </span>
    )
  const comma = text.lastIndexOf(',')
  const start = text.search(/\d/)
  return (
    <span className={cn('whitespace-nowrap', className)}>
      <span className="text-[0.5em]">{text.slice(0, start)}</span>
      {text.slice(start, comma)}
      <span className="text-[0.5em]">{text.slice(comma)}</span>
    </span>
  )
}
