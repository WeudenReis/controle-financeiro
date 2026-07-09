# Handoff: Poupi — Home do app de finanças pessoais

## Overview
Home (dashboard) de um app/web de finanças pessoais, para uso individual **e para casais** (cofre/meta compartilhada). Refatoração de uma versão anterior "com cara de IA" para algo **mais humano, acolhedor e divertido** — inspirado na leveza do Duolingo (cantos arredondados, botões "3D", cópia encorajadora, progresso gamificado, mascote).

Duas telas finais nesta entrega:
- **2a — Desktop** (web app, 1180px de largura de referência)
- **2b — Mobile** (tela de 394px dentro de um frame de celular)

Ambas com **tema claro e escuro** funcionando (botão no topo, preferência persistida).

> "Poupi" é um **nome provisório** (placeholder). Trocar à vontade — não é marca existente.

## About the Design Files
Os arquivos deste pacote são **referências de design feitas em HTML** — protótipos que mostram o visual e o comportamento pretendidos, **não código de produção pra copiar direto**. A tarefa é **recriar estes designs no ambiente do seu código** (React, Vue, React Native, SwiftUI, Flutter, etc.), usando os padrões e bibliotecas já estabelecidos ali. Se ainda não existe um ambiente, escolha o framework mais adequado e implemente as telas nele.

O HTML usa uma runtime interna (`support.js`) só para renderizar o protótipo — **ignore essa runtime na implementação**. O que importa é a estrutura visual, os tokens e os comportamentos descritos abaixo.

## Fidelity
**Alta fidelidade (hi-fi).** Cores, tipografia, espaçamentos, raios e interações estão finais. Recriar pixel-a-pixel usando os componentes/design system do seu código. Os números e textos são de exemplo (mock) — trocar por dados reais.

---

## Design Tokens

Todo o tema é dirigido por CSS custom properties aplicadas na raiz de cada tela. O toggle claro/escuro só troca esses valores. **Mesma paleta nas duas telas.**

### Cores — tema claro
| Token | Hex | Uso |
|---|---|---|
| `--bg` | `#FAF5EC` | fundo do app (creme quente) |
| `--panel` | `#FFFFFF` | topo/nav, tab bar |
| `--card` | `#FFFFFF` | cards |
| `--card2` | `#F4EFE6` | trilhos de progresso, hovers, chips neutros |
| `--ink` | `#2B2621` | texto principal (grafite quente) |
| `--ink2` | `#6C6157` | texto secundário |
| `--muted` | `#A79C8D` | texto terciário/legendas |
| `--line` | `#EBE4D7` | bordas/hairlines |
| `--accent` | `#46C05A` | verde primário (marca, positivo) |
| `--accent2` | `#EE7A54` | coral (casal, secundário) |
| `--accent3` | `#F2B33C` | âmbar (sequência/streak, alerta suave) |
| `--accent-ink` | `#FFFFFF` | texto sobre accent |
| `--accent-soft` | `#E4F3E4` | fundo tint verde (chips ativos) |
| `--pos` | `#46C05A` | receitas/positivo |
| `--neg` | `#E5574E` | despesas/negativo (vermelho quente) |
| `--pos-soft` | `#E4F3E4` | fundo chip receita |
| `--neg-soft` | `#FBE4DC` | fundo chip despesa |
| `--shadow` | `0 10px 30px rgba(74,54,38,.10)` | sombra dos cards |
| `--lip` | `#34A048` | "lábis" 3D (base escura do verde) |

### Cores — tema escuro
| Token | Hex |
|---|---|
| `--bg` | `#1B1915` |
| `--panel` | `#241F1A` |
| `--card` | `#241F1A` |
| `--card2` | `#2D2822` |
| `--ink` | `#F3ECE0` |
| `--ink2` | `#C3B8A8` |
| `--muted` | `#8A7F6F` |
| `--line` | `#362F27` |
| `--accent` | `#58D663` |
| `--accent2` | `#FF8F63` |
| `--accent3` | `#F5C24E` |
| `--accent-ink` | `#10210F` |
| `--accent-soft` | `#23331F` |
| `--pos` | `#58D663` |
| `--neg` | `#F0736A` |
| `--pos-soft` | `#23331F` |
| `--neg-soft` | `#382420` |
| `--shadow` | `0 14px 34px rgba(0,0,0,.5)` |
| `--lip` | `#2F8A38` |

Botões 3D usam `color-mix(in oklab, <cor>, #000 20–22%)` como base do lábis quando a cor não é o verde (ex.: botão coral do casal).

### Tipografia
- **Newsreader** (serifa, Google Fonts) — display/emocional: o número do saldo e a saudação ("Bom te ver, Ana."). Peso 500–600.
- **Nunito** (sans arredondada, Google Fonts) — todo o resto: nav, labels, valores, botões, listas. Pesos 600–900 (o app é "gordinho": muito 800/900).
- Números grandes usam `letter-spacing:-.01em`.

### Escala de raio
- Cards: 18–24px · Botões: 14–16px · Chips/tiles de categoria: 12–17px · Pills de nav: 12–13px · Avatares: 50% · Frame do celular: 42px (tela) / 54px (bezel).

### Sombras / profundidade
- Card padrão: `var(--shadow)` + borda `2px solid var(--line)` (borda grossa = ar "de brinquedo").
- Card-herói (saldo): `box-shadow: 0 8px 0 var(--lip)` (bloco sólido, sem blur) → sensação 3D.
- Botão primário: `box-shadow: 0 4px 0 <lip>`; no `:active` vira `translateY(3px)` + `0 1px 0 <lip>` (efeito de apertar).

### Espaçamento
Múltiplos de ~2px; paddings de card 16–28px; `gap` entre blocos 11–18px. Layout sempre com **flex/grid + gap** (nunca margens soltas).

---

## Screens / Views

### 2a — Desktop (largura de referência 1180px)
**Objetivo:** visão geral das finanças do mês, com metas, gastos por categoria, cofre do casal e últimos lançamentos.

**Layout (coluna):**
1. **Top bar** (`--panel`, borda inferior `--line`, padding 16×28):
   - Marca: mascote 40px (quadrado arredondado 14px `--accent`, lábis `0 4px 0 --lip`, carinha de olhos+sorriso em CSS) + "Poupi" (Nunito 900/22).
   - Nav pills: `Início` (ativo: `--accent-soft`/`--accent`, 800), `Lançamentos`, `Metas`, `A dois`, `Relatórios` (`--ink2`, 700; hover `--card2`). Raio 12.
   - Direita: chip de streak (`--accent-soft`, borda `1.5px --accent`, ponto `--accent3` com halo, texto "12 dias no verde" 800/13); botão de tema; avatar 40 (`--accent2`, inicial).
2. **Saudação:** data (`--muted` 12/700) · H1 Newsreader 31/500 "Bom te ver, Ana." · subtítulo Nunito 15/600 `--ink2`.
3. **Grid herói `1.55fr / 1fr`, gap 16:**
   - **Card saldo** (esquerda): `linear-gradient(150deg, var(--accent), color-mix(in oklab, var(--accent), #000 15%))`, raio 24, `box-shadow 0 8px 0 var(--lip)`, texto `--accent-ink`. Eyebrow "SALDO DE JULHO" (12.5/800, uppercase, opacity .9). Valor **Newsreader 47/600** "R$ 4.812,90". Dois chips translúcidos `rgba(255,255,255,.18)`: "↑ Entrou R$ 6.240", "↓ Saiu R$ 1.427". Botão branco 3D "＋ Novo lançamento" (texto `--accent`). Mascote flutuante no canto (anima `floaty`).
   - **Coluna direita (2 cards):** *Sequência* — tile `--accent3` 54px com "12", título "Sequência de 12 dias" + "Seu recorde é 18. Bora bater?". *Meta* — anel de progresso 66px (`conic-gradient(var(--accent) 84%, var(--card2) 0)` com furo `--card`, "84%"), "Viagem pra Bahia", "faltam R$ 640".
4. **Grid `1fr / 1fr`, gap 16:**
   - **"Para onde foi"**: rosca 142px `conic-gradient` — Moradia `--accent` 0–42%, Alimentação `--accent2` 42–63%, Lazer `--accent3` 63–82%, Outros `--muted` 82–100%; furo central mostra "Gasto R$ 1.427". Legenda: 4 linhas (quadradinho de cor + nome + %).
   - **"Time da casa"** (casal): 2 avatares sobrepostos (A `--accent`, L `--accent2`), "R$ 1.180 juntos", barra 59% `--accent2`, "Ana · R$ 700 / Léo · R$ 480", botão coral 3D "Guardar no cofre".
5. **"Movimentações"**: header com título + **segmentado `Eu` / `Nós`** (fundo `--card2`, ativo `--card` com sombra). 3 linhas separadas por hairline `--line`: chip de categoria 42px (inicial), nome + "categoria · data", valor à direita (`--pos` para receita, `--ink` para despesa). Ex.: Salário +R$ 6.240 · Mercado da semana −R$ 318,40 · Aluguel −R$ 1.450,00.

### 2b — Mobile (tela 394px, dentro de bezel de celular)
**Objetivo:** mesma home, priorizada para toque; navegação por **tab bar** inferior.

**Layout:** Bezel `#0E0E11` (raio 54, padding 12) → tela `--bg` (raio 42). De cima pra baixo:
1. **Status bar** 52px: "9:41" (900/15), dynamic island (pill escura centralizada), sinal (4 barras) + bateria (retângulo com preenchimento 72%) — todos em `--ink`.
2. **Header:** data + saudação Newsreader 23/500; botão de tema redondo (36px, ponto `--accent`); avatar 38 (`--accent2`).
3. **Card saldo:** igual ao desktop, valor Newsreader 37/600, dois chips, botão branco 3D. Mascote 46px no canto.
4. **Grid 2 col:** mini *Sequência* (tile `--accent3` "12" + "12 dias / no verde") · mini *Meta* (anel 46px "84%" + "Viagem").
5. **"Para onde foi":** rosca 98px + legenda de 3 linhas (Moradia/Alimentação/Lazer).
6. **"Time da casa":** avatares + "R$ 1.180" à direita + barra 59%; "Ana · R$ 700 / Léo · R$ 480".
7. **"Recentes":** 2 linhas (Salário, Mercado) com chips 38px.
8. **Tab bar** (`--panel`, borda superior): `Início` (ativo, quadradinho + label `--accent`), `Extrato` (2 barras), **FAB central ＋** (círculo 52 `--accent`, elevado `margin-top:-22`, `box-shadow 0 5px 0 --lip`), `Metas` (anel), `A dois` (2 círculos). Abaixo, **home indicator** (barra 132×5, `--ink` opacity .22).

---

## Interactions & Behavior
- **Toggle claro/escuro:** botão no topo de cada tela. Alterna todas as cores trocando as CSS custom properties na raiz da tela. **Persistência:** `localStorage["poupi-theme-2"] = "light" | "dark"`; ao carregar, restaura. Sem flash: o tema claro é o default renderizado.
- **Botões primários (3D):** repouso `box-shadow: 0 4px 0 <lip>`; `:active` → `transform: translateY(3px)` + `box-shadow: 0 1px 0 <lip>`. Transição ~80ms.
- **Hover:** nav pills, linhas de lançamento e itens de menu recebem `background: var(--card2)`.
- **Mascote:** animação `floaty` (`@keyframes`: translateY 0→-6px e leve rotação -2°→2°), 4s ease-in-out infinita.
- **Segmentado Eu/Nós** (desktop) e **tabs** (mobile): trocam o escopo dos dados exibidos (individual vs. compartilhado). No protótipo são estáticos; implementar a troca real.
- **Responsivo:** 2a é a versão wide; 2b a compacta. Entre ~700–1024px, colapsar os grids `1.55/1` e `1/1` para 1 coluna e mover a nav do topo para uma tab bar (como 2b).

## State Management
Estado sugerido (o protótipo é mockado):
- `theme: 'light' | 'dark'` (persistido).
- `scope: 'eu' | 'nos'` (individual vs. casal) — filtra saldo, gastos, lançamentos.
- `month` selecionado.
- Dados: `balance`, `income`, `expenses`, `committedPct`, `streakDays` (+ `recordDays`), `goals[] {name, current, target}`, `couple { members[], contributions[], vaultTotal }`, `categories[] {name, amount, pct, color}`, `transactions[] {name, category, date, amount, type}`.
- Ações: novo lançamento (CTA), guardar no cofre, ver tudo, trocar tema/escopo.

## Assets
- **Sem imagens externas.** Mascote, ícones de nav, status bar, gráfico de rosca e anéis de meta são **100% CSS** (formas simples + `conic-gradient`). Ao implementar, recomendo trocar os ícones por um set consistente (ex.: Lucide/Phosphor) e manter a rosca/anéis via SVG ou lib de charts.
- **Fontes (Google Fonts):** `Newsreader` e `Nunito`. (O protótipo também carrega `Plus Jakarta Sans`, usada só numa exploração antiga — não é necessária nas telas finais.)
- Avatares são iniciais em círculo (placeholder) — trocar por foto do usuário quando houver.

## Files
- **`Poupi-Home.dc.html`** — arquivo final com as duas telas (2a desktop + 2b mobile). É a referência principal.
- **`support.js`** — runtime necessária só para abrir/renderizar o `.dc.html` no navegador (com internet para as fontes). **Não portar** para o app.
- Abrir: coloque os dois no mesmo diretório e abra o `.dc.html` no navegador. Use o botão no topo para ver claro/escuro.
