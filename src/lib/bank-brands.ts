// Identidade visual dos bancos: cores da marca + monograma (as "logos" do design base).
// 100% CSS — badge quadrado arredondado com a cor da marca e as iniciais.

export type BankBrand = {
  initials: string
  badgeBg: string   // fundo do monograma
  badgeFg: string   // cor das iniciais
  gradient: string  // gradiente do cartão (carteira)
  cardText: string  // cor do nome no cartão colorido
  cardSub: string   // cor do texto secundário no cartão
}

const DEFAULT: BankBrand = {
  initials: 'P',
  badgeBg: '#1B3A2E',
  badgeFg: '#CBB081',
  gradient: 'linear-gradient(150deg,#2E6E59,#12211B)',
  cardText: '#EDF2EA',
  cardSub: 'rgba(255,255,255,.65)',
}

export function bankBrand(name: string): BankBrand {
  const n = (name || '').toLowerCase()

  if (n.includes('brasil') || n === 'bb')
    return { initials: 'BB', badgeBg: '#0A2568', badgeFg: '#FCE21A', gradient: 'linear-gradient(150deg,#1E46B0,#0A2568)', cardText: '#FCE21A', cardSub: 'rgba(255,255,255,.72)' }

  if (n.includes('inter'))
    return { initials: 'in', badgeBg: '#EA7100', badgeFg: '#FFFFFF', gradient: 'linear-gradient(150deg,#FF8324,#E25100)', cardText: '#FFFFFF', cardSub: 'rgba(255,255,255,.8)' }

  if (n.includes('nubank') || n.includes('nu '))
    return { initials: 'N', badgeBg: '#820AD1', badgeFg: '#FFFFFF', gradient: 'linear-gradient(150deg,#9A1BD1,#5E0C97)', cardText: '#FFFFFF', cardSub: 'rgba(255,255,255,.8)' }

  if (n.includes('itau') || n.includes('itaú'))
    return { initials: 'it', badgeBg: '#003399', badgeFg: '#FF6200', gradient: 'linear-gradient(150deg,#EC7000,#B85200)', cardText: '#FFFFFF', cardSub: 'rgba(255,255,255,.8)' }

  if (n.includes('santander'))
    return { initials: 'S', badgeBg: '#EC0000', badgeFg: '#FFFFFF', gradient: 'linear-gradient(150deg,#EC0000,#990000)', cardText: '#FFFFFF', cardSub: 'rgba(255,255,255,.8)' }

  if (n.includes('caixa'))
    return { initials: 'CX', badgeBg: '#005CA9', badgeFg: '#F39200', gradient: 'linear-gradient(150deg,#0070AF,#00396A)', cardText: '#F39200', cardSub: 'rgba(255,255,255,.8)' }

  if (n.includes('bradesco'))
    return { initials: 'br', badgeBg: '#CC092F', badgeFg: '#FFFFFF', gradient: 'linear-gradient(150deg,#CC092F,#6E0019)', cardText: '#FFFFFF', cardSub: 'rgba(255,255,255,.8)' }

  if (n.includes('c6'))
    return { initials: 'C6', badgeBg: '#1D1D1B', badgeFg: '#FFFFFF', gradient: 'linear-gradient(150deg,#3A3A3A,#101010)', cardText: '#FFFFFF', cardSub: 'rgba(255,255,255,.8)' }

  if (n.includes('picpay'))
    return { initials: 'pp', badgeBg: '#11C76F', badgeFg: '#0A2E1C', gradient: 'linear-gradient(150deg,#21C25E,#0E7C3A)', cardText: '#FFFFFF', cardSub: 'rgba(255,255,255,.8)' }

  // fallback: iniciais do nome sobre a marca Poupi
  const initials = (name || 'Banco')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0])
    .join('')
    .toUpperCase() || 'B'
  return { ...DEFAULT, initials }
}
