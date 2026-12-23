// Desenho do widget do iPhone, em PNG. Fundo transparente: quem pinta o fundo é o widget, e assim ele continua
// legível na tela de início tingida ou transparente, onde o iOS troca todas as cores por uma só.
// Por isso a hierarquia vem de tamanho e opacidade, e a cor só reforça.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { CSSProperties, ReactNode } from 'react'
import { ImageResponse } from 'next/og'
import { MOMENT_LABEL } from '@/components/plan/plan-utils'
import { shortDate } from '@/lib/client/format'
import { toCents } from '@/lib/domain/money'
import type { BlockTone } from '@/lib/domain/plan'
import type { WidgetBill, WidgetData, WidgetSide } from '@/lib/widget/data'
import { widgetSize, type WidgetFamily } from '@/lib/widget/size'

// o iPhone usa 3 pixels por ponto
const SCALE = 3
const px = (points: number) => points * SCALE
const MARGIN = 16

const INK = '#eef2ee'
const INK_2 = 'rgba(238, 242, 238, 0.68)'
const LINE = 'rgba(238, 242, 238, 0.16)'
const OUT = '#e08a84'
// `left` é o champagne da marca com transparência: sobre o verde dá a mesma cor, e na tela tingida não se confunde com o pago
const TONE: Record<BlockTone, string> = { paid: '#5fbf8f', open: 'rgba(238, 242, 238, 0.24)', reserve: 'rgba(238, 242, 238, 0.5)', save: 'rgba(255, 219, 158, 0.76)', left: 'rgba(238, 242, 238, 0.5)' }

// Phosphor, peso fill
const ICON = {
  coins:
    'M184,89.57V84c0-25.08-37.83-44-88-44S8,58.92,8,84v40c0,20.89,26.25,37.49,64,42.46V172c0,25.08,37.83,44,88,44s88-18.92,88-44V132C248,111.3,222.58,94.68,184,89.57ZM56,146.87C36.41,141.4,24,132.39,24,124V109.93c8.16,5.78,19.09,10.44,32,13.57Zm80-23.37c12.91-3.13,23.84-7.79,32-13.57V124c0,8.39-12.41,17.4-32,22.87Zm-16,71.37C100.41,189.4,88,180.39,88,172v-4.17c2.63.1,5.29.17,8,.17,3.88,0,7.67-.13,11.39-.35A121.92,121.92,0,0,0,120,171.41Zm0-44.62A163,163,0,0,1,96,152a163,163,0,0,1-24-1.75V126.46A183.74,183.74,0,0,0,96,128a183.74,183.74,0,0,0,24-1.54Zm64,48a165.45,165.45,0,0,1-48,0V174.4a179.48,179.48,0,0,0,24,1.6,183.74,183.74,0,0,0,24-1.54ZM232,172c0,8.39-12.41,17.4-32,22.87V171.5c12.91-3.13,23.84-7.79,32-13.57Z',
  bank: 'M248,208a8,8,0,0,1-8,8H16a8,8,0,0,1,0-16H240A8,8,0,0,1,248,208ZM16.3,98.18a8,8,0,0,1,3.51-9l104-64a8,8,0,0,1,8.38,0l104,64A8,8,0,0,1,232,104H208v64h16a8,8,0,0,1,0,16H32a8,8,0,0,1,0-16H48V104H24A8,8,0,0,1,16.3,98.18ZM144,160a8,8,0,0,0,16,0V112a8,8,0,0,0-16,0Zm-48,0a8,8,0,0,0,16,0V112a8,8,0,0,0-16,0Z',
  piggy:
    'M226,88.08c-.4-1-.82-2-1.25-3a87.93,87.93,0,0,0-30.17-37H216a8,8,0,0,0,0-16H112a88.12,88.12,0,0,0-87.72,81A32,32,0,0,0,0,144a8,8,0,0,0,16,0,16,16,0,0,1,8.57-14.16A87.69,87.69,0,0,0,46,178.22l12.56,35.16A16,16,0,0,0,73.64,224H86.36a16,16,0,0,0,15.07-10.62l1.92-5.38h57.3l1.92,5.38A16,16,0,0,0,177.64,224h12.72a16,16,0,0,0,15.07-10.62L221.64,168H224a24,24,0,0,0,24-24V112A24,24,0,0,0,226,88.08ZM152,72H112a8,8,0,0,1,0-16h40a8,8,0,0,1,0,16Zm28,56a12,12,0,1,1,12-12A12,12,0,0,1,180,128Z',
  wallet:
    'M216,64H56a8,8,0,0,1,0-16H192a8,8,0,0,0,0-16H56A24,24,0,0,0,32,56V184a24,24,0,0,0,24,24H216a16,16,0,0,0,16-16V80A16,16,0,0,0,216,64Zm-36,80a12,12,0,1,1,12-12A12,12,0,0,1,180,144Z',
}

// Só o que a Instrument Sans tem (conferido nos arquivos). Emoji ou letra de fora faria o next/og buscar na internet.
export const drawable = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[^ -~¡-ſ‘’“”…–]|[¤¦¬±²³µ¹¼½¾ĸĿŀŉŦŧſ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

const number = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const amountText = (v: number) => number.format(Math.abs(v))

const Icon = ({ name, size, color = INK }: { name: keyof typeof ICON; size: number; color?: string }) => (
  <svg width={px(size)} height={px(size)} viewBox="0 0 256 256" style={{ flexShrink: 0 }}>
    <path d={ICON[name]} fill={color} />
  </svg>
)

const Row = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <div style={{ display: 'flex', alignItems: 'center', ...style }}>{children}</div>
const Col = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <div style={{ display: 'flex', flexDirection: 'column', ...style }}>{children}</div>

const text = (size: number, weight: 400 | 500 | 600 = 400, color = INK): CSSProperties => ({ fontSize: px(size), fontWeight: weight, color, lineHeight: 1.25, whiteSpace: 'nowrap' })

// parte da linha que fica abaixo da base na Instrument Serif (medida na fonte)
const BELOW = 0.16
// largura de cada caractere, idem
const advance = (c: string) => (c === '.' || c === ',' ? 0.23 : 0.46)

// Valor grande em serifa, com o R$ menor na mesma linha de base. Encolhe quando não cabe na largura.
function Money({ value, size, width }: { value: number; size: number; width: number }) {
  const label = amountText(value)
  const sign = value < 0 ? '- R$' : 'R$'
  const need = Array.from(label).reduce((s, c) => s + advance(c), 0) + (value < 0 ? 0.85 : 0.62)
  const fit = Math.min(size, width / need)
  const small = fit * 0.5
  return (
    <Row style={{ alignItems: 'flex-end', fontFamily: 'Serif', lineHeight: 1, whiteSpace: 'nowrap' }}>
      <span style={{ fontSize: px(small), color: value < 0 ? OUT : INK_2, marginRight: px(fit * 0.12), marginBottom: px((fit - small) * BELOW) }}>{sign}</span>
      <span style={{ fontSize: px(fit), color: value < 0 ? OUT : INK }}>{label}</span>
    </Row>
  )
}

function Place({ icon, label, value, size, width }: { icon: keyof typeof ICON; label: string; value: number; size: number; width: number }) {
  return (
    <Col style={{ width: px(width) }}>
      <Row>
        <Icon name={icon} size={15} />
        <span style={{ ...text(13, 500, INK_2), marginLeft: px(5) }}>{label}</span>
      </Row>
      <Row style={{ marginTop: px(3) }}>
        <Money value={value} size={size} width={width} />
      </Row>
    </Col>
  )
}

function Bar({ side, width, height }: { side: WidgetSide; width: number; height: number }) {
  return (
    <div style={{ display: 'flex', position: 'relative', width: px(width), height: px(height) }}>
      {side.blocks.map((b, i) => (
        <div
          key={b.key}
          style={{ height: px(height), minWidth: px(3), flexGrow: b.cents, flexBasis: 0, borderRadius: px(3.5), marginLeft: i ? px(2) : 0, backgroundColor: TONE[b.tone] }}
        />
      ))}
      {side.limit !== null && <div style={{ position: 'absolute', top: px(-3), left: px(side.limit * width - 1.5), width: px(3), height: px(height + 6), borderRadius: px(2), backgroundColor: OUT }} />}
    </div>
  )
}

function Side({ side, width }: { side: WidgetSide; width: number }) {
  return (
    <Col style={{ width: px(width) }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <span style={text(13, 600)}>{MOMENT_LABEL[side.moment]}</span>
        {!side.received && <span style={text(13, 400, INK_2)}>{shortDate(side.payday)}</span>}
      </Row>
      <Row style={{ marginTop: px(6), marginBottom: px(6) }}>
        <Bar side={side} width={width} height={12} />
      </Row>
      <Row style={{ alignItems: 'baseline' }}>
        <span style={text(13, 500)}>{`R$ ${amountText(side.toPay)}`}</span>
        <span style={{ ...text(13, 400, INK_2), marginLeft: px(4) }}>a pagar</span>
      </Row>
    </Col>
  )
}

const Nothing = () => <span style={text(13, 500, INK_2)}>Nenhuma conta a pagar</span>

// Um saldo em uma linha, só com o ícone
const Line = ({ icon, value, style }: { icon: keyof typeof ICON; value: number; style?: CSSProperties }) => (
  <Row style={style}>
    <Icon name={icon} size={15} />
    <span style={{ ...text(13, 500, value < 0 ? OUT : INK), marginLeft: px(5) }}>{`${value < 0 ? '- ' : ''}R$ ${amountText(value)}`}</span>
  </Row>
)

// O número da frente: quanto dá para gastar hoje, com os saldos embaixo. Sem ele, o saldo da conta.
function Front({ data, width }: { data: WidgetData; width: number }) {
  if (data.today === null) return <Place icon="bank" label="Na conta" value={data.account} size={34} width={width} />
  return <Place icon="coins" label={width < 125 ? 'Hoje' : 'Para gastar hoje'} value={data.today} size={34} width={width} />
}

function Small({ data, width, height }: { data: WidgetData; width: number; height: number }) {
  const side = data.sides[0]
  const both = data.today !== null && height >= 134
  return (
    <Col style={{ flexGrow: 1, justifyContent: 'space-between' }}>
      <Front data={data} width={width} />
      <Col>
        {data.today !== null && <Line icon="bank" value={data.account} />}
        {(data.today === null || both) && <Line icon="piggy" value={data.saved} style={{ marginTop: px(both ? 3 : 0) }} />}
      </Col>
      {side ? (
        <Col>
          <Bar side={side} width={width} height={12} />
          <Row style={{ marginTop: px(6), alignItems: 'baseline' }}>
            <span style={text(13, 500)}>{`R$ ${amountText(side.toPay)}`}</span>
            <span style={{ ...text(13, 400, INK_2), marginLeft: px(4) }}>a pagar</span>
          </Row>
        </Col>
      ) : (
        <Nothing />
      )}
    </Col>
  )
}

function Medium({ data, width }: { data: WidgetData; width: number }) {
  const gap = 17
  const left = Math.round((width - gap * 2) * 0.44)
  const right = width - gap * 2 - left
  return (
    <Row style={{ flexGrow: 1, alignItems: 'stretch' }}>
      <Col style={{ width: px(left), justifyContent: 'space-between' }}>
        <Front data={data} width={left} />
        {data.today === null ? (
          <Place icon="piggy" label="Guardado" value={data.saved} size={26} width={left} />
        ) : (
          <Col>
            <Line icon="bank" value={data.account} />
            <Line icon="piggy" value={data.saved} style={{ marginTop: px(5) }} />
          </Col>
        )}
      </Col>
      <div style={{ width: px(1), backgroundColor: LINE, marginLeft: px(gap), marginRight: px(gap - 1) }} />
      <Col style={{ width: px(right), justifyContent: data.sides.length > 1 ? 'space-between' : 'center' }}>
        {data.sides.length === 0 && <Nothing />}
        {data.sides.map((s) => (
          <Side key={s.payday} side={s} width={right} />
        ))}
      </Col>
    </Row>
  )
}

const ROW_MIN = 25
const ROW_MAX = 34

// a data só aparece na primeira conta de cada dia
function BillRow({ bill, date, height }: { bill: WidgetBill; date: boolean; height: number }) {
  return (
    <Row style={{ height: px(height) }}>
      <span style={{ ...text(13, 400, INK_2), width: px(50) }}>{date ? shortDate(bill.payday) : ''}</span>
      <span style={{ ...text(14), flexGrow: 1, flexBasis: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{drawable(bill.name) || 'Conta'}</span>
      <span style={{ ...text(14, 500), marginLeft: px(8) }}>{`R$ ${amountText(bill.amount)}`}</span>
    </Row>
  )
}

function Large({ data, width, height }: { data: WidgetData; width: number; height: number }) {
  const gap = 24
  const half = (width - gap) / 2
  const line = { height: px(1), backgroundColor: LINE, marginTop: px(13), marginBottom: px(13) }
  // o dia vem primeiro, na mesma linha das carteiras
  const wallets: Array<{ label: string; amount: number; icon: keyof typeof ICON }> = [
    ...(data.today === null ? [] : [{ label: 'Hoje', amount: data.today, icon: 'coins' as const }]),
    ...data.wallets.map((w) => ({ ...w, icon: 'wallet' as const })),
  ].slice(0, 2)
  // o que sobra embaixo dos números (58), das carteiras (26), das barras (57) e das duas linhas (27 cada)
  const room = height - 58 - (wallets.length ? 26 : 0) - 57 - 54 + 6
  const fits = Math.floor(room / ROW_MIN)
  const shown = data.bills.length > fits ? data.bills.slice(0, fits - 1) : data.bills
  const rest = data.bills.slice(shown.length)
  const row = Math.min(ROW_MAX, room / (shown.length + (rest.length ? 1 : 0) || 1))
  return (
    <Col style={{ flexGrow: 1 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Place icon="bank" label="Na conta" value={data.account} size={36} width={half} />
        <Place icon="piggy" label="Guardado" value={data.saved} size={36} width={half} />
      </Row>
      {wallets.length > 0 && (
        <Row style={{ marginTop: px(9), justifyContent: 'space-between' }}>
          {wallets.map((w) => (
            <Row key={w.label} style={{ width: px(wallets.length > 1 ? half : width) }}>
              <Icon name={w.icon} size={15} />
              <span style={{ ...text(13, 500, INK_2), marginLeft: px(5), flexShrink: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{drawable(w.label) || 'Carteira'}</span>
              <span style={{ ...text(13, 500, w.amount < 0 ? OUT : INK), marginLeft: px(6), flexShrink: 0 }}>{`${w.amount < 0 ? '- ' : ''}R$ ${amountText(w.amount)}`}</span>
            </Row>
          ))}
        </Row>
      )}
      <div style={line} />
      <Row style={{ justifyContent: 'space-between' }}>
        {data.sides.length === 0 && <Nothing />}
        {data.sides.map((s) => (
          <Side key={s.payday} side={s} width={data.sides.length > 1 ? half : width} />
        ))}
      </Row>
      {data.bills.length > 0 && <div style={{ ...line, marginBottom: px(7) }} />}
      {shown.map((b, i) => (
        <BillRow key={b.id} bill={b} date={b.payday !== shown[i - 1]?.payday} height={row} />
      ))}
      {rest.length > 0 && (
        <Row style={{ height: px(row), justifyContent: 'space-between' }}>
          <span style={{ ...text(14, 400, INK_2), marginLeft: px(50) }}>{`e mais ${rest.length}`}</span>
          <span style={text(14, 400, INK_2)}>{`R$ ${amountText(rest.reduce((s, b) => s + toCents(b.amount), 0) / 100)}`}</span>
        </Row>
      )}
    </Col>
  )
}

const FONTS = [
  { file: 'InstrumentSans-Regular.ttf', name: 'Sans', weight: 400 },
  { file: 'InstrumentSans-Medium.ttf', name: 'Sans', weight: 500 },
  { file: 'InstrumentSans-SemiBold.ttf', name: 'Sans', weight: 600 },
  { file: 'InstrumentSerif-Regular.ttf', name: 'Serif', weight: 400 },
] as const

let fonts: Promise<Array<{ name: string; weight: 400 | 500 | 600; style: 'normal'; data: Buffer }>> | null = null
const loadFonts = () => (fonts ??= Promise.all(FONTS.map(async (f) => ({ name: f.name, weight: f.weight, style: 'normal' as const, data: await readFile(join(process.cwd(), 'assets/fonts', f.file)) }))))

const LAYOUT = { small: Small, medium: Medium, large: Large }

export async function widgetImage(data: WidgetData, family: WidgetFamily, screen: string | null): Promise<Response> {
  const { width, height } = widgetSize(family, screen)
  const Layout = LAYOUT[family]
  const image = new ImageResponse(
    (
      <div style={{ display: 'flex', width: '100%', height: '100%', padding: px(MARGIN), fontFamily: 'Sans', color: INK }}>
        <Layout data={data} width={width - MARGIN * 2} height={height - MARGIN * 2} />
      </div>
    ),
    { width: px(width), height: px(height), fonts: await loadFonts() },
  )
  // espera o desenho terminar: se falhar, vira erro de verdade, e não um PNG cortado com status 200
  const png = await image.arrayBuffer()
  // dinheiro na imagem: ninguém no caminho pode guardar cópia
  return new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' } })
}
