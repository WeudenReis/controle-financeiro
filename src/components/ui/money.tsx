import { formatBRL } from '@/lib/domain/money'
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
