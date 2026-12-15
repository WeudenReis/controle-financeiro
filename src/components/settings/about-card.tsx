import { Card } from '@/components/ui/section'
import { fullDateTime, timeAgo } from '@/lib/client/relative-time'
import pkg from '../../../package.json'

// Sobre: última importação, quantos lançamentos o app guarda e a versão.
export function AboutCard({ lastSync, count }: { lastSync: string | null; count: number }) {
  const rows: Array<[string, React.ReactNode]> = [
    ['Última importação dos bancos', lastSync ? <span key="s" title={fullDateTime(lastSync)}>{timeAgo(lastSync)}</span> : 'Nenhuma ainda'],
    ['Lançamentos guardados', count.toLocaleString('pt-BR')],
    ['Versão do app', pkg.version],
  ]
  return (
    <Card title="Sobre">
      <dl className="p-divide">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
            <dt className="text-base text-p-ink-2">{k}</dt>
            <dd className="text-right text-base font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
