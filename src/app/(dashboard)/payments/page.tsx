import PageShell from '@/components/layout/page-shell'
import ComingSoon from '@/components/layout/coming-soon'
import { ArrowLeftRight } from 'lucide-react'

export default function PaymentsPage() {
  return (
    <PageShell title="Pagamentos" subtitle="Contas a pagar, Pix, boletos e recargas">
      <ComingSoon
        icon={<ArrowLeftRight size={26} />}
        title="Pague suas contas sem sair do Poupi"
        description="Aqui você vai ver suas contas a pagar dos próximos dias — aluguel, faturas, energia — e poderá pagar por Pix ou boleto direto do app, além de agendar recargas."
        bullets={[
          'Contas a pagar com vencimento e lembretes',
          'Pix, transferência, boleto e recarga',
          'Baixa automática quando a fatura é paga',
        ]}
        cta={{ href: '/transactions', label: 'Ver meus lançamentos' }}
      />
    </PageShell>
  )
}
