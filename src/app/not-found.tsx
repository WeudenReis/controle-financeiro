import Link from 'next/link'
import { AlertTriangle, Home } from 'lucide-react'

export default function NotFound() {
    return (
        <div className="page-bg min-h-screen flex items-center justify-center p-4">
            <div className="max-w-md w-full glass-card p-8 text-center space-y-6">
                <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center mx-auto border-2 border-primary/30">
                    <AlertTriangle className="w-10 h-10 text-primary" />
                </div>

                <div className="space-y-2">
                    <h1 className="text-4xl font-bold gradient-text">404</h1>
                    <h2 className="text-xl font-semibold text-foreground">Oops! Rota não encontrada.</h2>
                    <p className="text-muted-foreground text-sm">
                        Parece que você tentou acessar uma página que não existe no nosso sistema ou a URL está incorreta.
                    </p>
                </div>

                <Link
                    href="/dashboard"
                    className="btn-primary inline-flex items-center gap-2 px-6 py-3"
                >
                    <Home size={18} />
                    Voltar ao Dashboard
                </Link>
            </div>
        </div>
    )
}
