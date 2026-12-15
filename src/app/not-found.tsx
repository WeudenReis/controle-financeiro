import Link from 'next/link'
import { buttonClasses } from '@/components/ui/button-styles'

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-p-bg px-6 py-10">
      <div className="w-full max-w-[420px]">
        <h1 className="font-serif text-[48px] font-normal leading-none">Página não encontrada</h1>
        <p className="mb-6 mt-3 text-lg text-p-ink-2">O endereço não existe ou mudou de lugar.</p>
        <Link href="/dashboard" className={buttonClasses({ size: 'lg' })}>
          Voltar ao início
        </Link>
      </div>
    </main>
  )
}
