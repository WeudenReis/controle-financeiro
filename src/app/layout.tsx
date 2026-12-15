import type { Metadata, Viewport } from 'next'
import { Instrument_Sans, Instrument_Serif } from 'next/font/google'
import './globals.css'
import { ThemeProvider } from '@/components/theme-provider'
import { RegisterServiceWorker } from '@/components/register-sw'
import { ThemeColor } from '@/components/theme-color'
import { Toaster } from '@/components/ui/toast'

const instrumentSans = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans-app',
  display: 'swap',
})

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  variable: '--font-serif-app',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Poupi',
  description: 'Controle financeiro pessoal',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Poupi',
  },
  formatDetection: {
    telephone: false,
  },
}

// Sem maximumScale e sem userScalable: o usuário pode dar zoom.
// A cor da barra do navegador acompanha o tema escolhido (ver ThemeColor).
export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={`${instrumentSans.variable} ${instrumentSerif.variable}`}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
          <ThemeColor />
          <RegisterServiceWorker />
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  )
}
