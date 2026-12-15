'use client'

// Seletor de ícones do Phosphor com busca, reutilizável (metas, categorias). Mostra só os ícones do
// mapa de icon.tsx (ICON_NAMES). A busca entende português: cada ícone tem um nome e sinônimos.
import { useMemo, useState } from 'react'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { ICON_NAMES, Icon, type IconName } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

// primeiro termo = nome em português (vira o rótulo do botão); o resto, sinônimos de busca
const WORDS: Partial<Record<IconName, string>> = {
  ForkKnife: 'Alimentação comida restaurante garfo',
  ShoppingCart: 'Mercado compras carrinho supermercado',
  House: 'Casa moradia lar imóvel',
  Car: 'Carro automóvel veículo',
  FirstAidKit: 'Saúde primeiros socorros emergência',
  GraduationCap: 'Educação formatura estudo faculdade curso',
  GameController: 'Jogos videogame lazer',
  TShirt: 'Roupa camiseta vestuário',
  Repeat: 'Repetir assinatura recorrente',
  Lightning: 'Energia luz raio',
  CreditCard: 'Cartão de crédito',
  Receipt: 'Conta recibo nota',
  DotsThreeCircle: 'Outros mais',
  Briefcase: 'Trabalho maleta emprego',
  Coins: 'Moedas dinheiro',
  Laptop: 'Notebook computador',
  ChartLineUp: 'Gráfico investimento crescimento',
  ArrowUDownLeft: 'Estorno devolução',
  Airplane: 'Viagem avião voo férias',
  Bank: 'Banco',
  Barbell: 'Academia musculação treino',
  Basket: 'Cesta feira compras',
  Bed: 'Cama hotel dormir',
  Bicycle: 'Bicicleta bike',
  Bus: 'Ônibus transporte',
  Cake: 'Bolo aniversário festa',
  Camera: 'Câmera foto fotografia',
  Cat: 'Gato pet',
  Dog: 'Cachorro cão pet',
  Coffee: 'Café padaria',
  Gift: 'Presente',
  Heart: 'Coração amor',
  Hamburger: 'Hambúrguer lanche',
  MusicNotes: 'Música',
  FilmSlate: 'Cinema filme',
  PiggyBank: 'Cofrinho poupança reserva de emergência economia',
  Wallet: 'Carteira',
  Phone: 'Telefone ligação',
  WifiHigh: 'Internet wifi',
  Drop: 'Água gota',
  GasPump: 'Combustível gasolina posto',
  Wrench: 'Manutenção conserto chave',
  Baby: 'Bebê filho criança',
  Buildings: 'Apartamento prédio imóvel',
  Backpack: 'Mochila escola',
  Book: 'Livro leitura',
  Pill: 'Remédio farmácia',
  Scissors: 'Tesoura cabelo salão',
  Sneaker: 'Tênis esporte',
  Television: 'Televisão tv',
  Tree: 'Árvore natureza',
  Umbrella: 'Guarda-chuva proteção seguro reserva',
  Target: 'Meta alvo objetivo',
  Flag: 'Bandeira marco',
  Star: 'Estrela favorito',
  Ticket: 'Ingresso show evento',
  Money: 'Dinheiro nota',
  Handshake: 'Acordo negócio',
  Storefront: 'Loja comércio',
  Taxi: 'Táxi aplicativo corrida',
  Train: 'Trem metrô',
  Motorcycle: 'Moto motocicleta',
  Boat: 'Barco lancha',
  Hammer: 'Reforma obra martelo',
  Plant: 'Planta jardim',
  Handbag: 'Bolsa',
  Suitcase: 'Mala viagem',
  Globe: 'Mundo planeta intercâmbio',
  Tooth: 'Dentista dente',
  Pizza: 'Pizza',
  Wine: 'Vinho bebida bar',
  Popcorn: 'Pipoca cinema',
  Guitar: 'Violão guitarra instrumento',
  Palette: 'Arte pintura',
  PawPrint: 'Pata animal pet veterinário',
  TrendUp: 'Alta rendimento lucro',
  HandCoins: 'Empréstimo ganho',
  Percent: 'Porcentagem juros desconto',
  Bathtub: 'Banheira banheiro',
  Couch: 'Sofá móveis sala',
  Lightbulb: 'Lâmpada ideia',
  Fire: 'Fogo gás',
  Flower: 'Flor',
  Plug: 'Tomada energia',
  DeviceMobile: 'Celular smartphone',
  Headphones: 'Fone de ouvido',
  Newspaper: 'Jornal notícia revista',
  Package: 'Pacote encomenda caixa',
  Truck: 'Caminhão mudança frete',
  Eyeglasses: 'Óculos',
  Diamond: 'Diamante joia',
  Crown: 'Coroa luxo',
  Rocket: 'Foguete projeto',
  Trophy: 'Troféu conquista',
  Key: 'Chave casa própria',
  Stethoscope: 'Médico consulta estetoscópio',
  Cardholder: 'Porta-cartão',
  ArrowsClockwise: 'Atualizar sincronizar',
  Kanban: 'Quadro kanban',
  Tag: 'Etiqueta preço',
  ClockCounterClockwise: 'Histórico relógio',
  GearSix: 'Ajustes engrenagem',
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const ITEMS = ICON_NAMES.map((name) => {
  const words = WORDS[name] ?? name
  return { name, label: words.split(' ')[0], haystack: fold(`${words} ${name}`) }
})

interface IconPickerProps {
  value: string
  onChange: (name: string) => void
  className?: string
}

// O escolhido é sólido da marca (ícone cheio). Alvo de toque de 44px.
export function IconPicker({ value, onChange, className }: IconPickerProps) {
  const [query, setQuery] = useState('')
  const found = useMemo(() => {
    const q = fold(query.trim())
    if (!q) return ITEMS
    return ITEMS.filter((i) => q.split(/\s+/).every((part) => i.haystack.includes(part)))
  }, [query])

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="relative">
        <MagnifyingGlass size={18} weight="fill" aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-p-ink-2" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar ícone"
          placeholder="Buscar ícone, como carro ou casa"
          autoComplete="off"
          className="h-11 w-full rounded-ctl border border-p-field bg-p-surface pl-10 pr-3 text-p-ink placeholder:text-p-ink-2 hover:border-p-ink-2"
        />
      </div>
      {found.length === 0 ? (
        <p className="py-4 text-center text-base text-p-ink-2">Nenhum ícone com esse nome.</p>
      ) : (
        <div role="radiogroup" aria-label="Ícone" className="grid max-h-[208px] grid-cols-6 gap-1 overflow-y-auto overscroll-contain rounded-ctl bg-p-surface-2 p-1 sm:grid-cols-8">
          {found.map((i) => {
            const on = i.name === value
            return (
              <button
                key={i.name}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={i.label}
                title={i.label}
                onClick={() => onChange(i.name)}
                className={cn(
                  'flex h-11 w-full items-center justify-center rounded-lg transition-colors',
                  on ? 'bg-p-brand text-p-brand-ink' : 'text-p-ink hover:bg-p-surface',
                )}
              >
                <Icon name={i.name} size={22} weight={on ? 'fill' : 'regular'} />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
