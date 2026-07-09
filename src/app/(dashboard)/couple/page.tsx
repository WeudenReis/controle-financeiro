import PageShell from '@/components/layout/page-shell'
import ComingSoon from '@/components/layout/coming-soon'
import { Heart } from 'lucide-react'

export default function CouplePage() {
  return (
    <PageShell title="A dois" subtitle="Cofre compartilhado e finanças do casal">
      <ComingSoon
        icon={<Heart size={26} />}
        title="Finanças a dois, sem planilha"
        description="Convide seu par para um cofre compartilhado: vocês guardam juntos para as metas do casal, dividem despesas meio a meio e acompanham quem pagou o quê — tudo em um lugar."
        bullets={[
          'Cofre compartilhado com meta do casal',
          'Divisão de despesas e acerto de contas',
          'Linha do tempo de quem guardou e quem pagou',
        ]}
        cta={{ href: '/goals', label: 'Ver minhas metas' }}
      />
    </PageShell>
  )
}
