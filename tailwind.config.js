/** @type {import('tailwindcss').Config} */
// Tokens do design.md (variáveis --p-* em globals.css). Cores são hex sólidos:
// não use opacidade (bg-p-brand/10) com elas; para um tom mais suave use p-surface-2.
const v = (name) => `var(--p-${name})`

module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'p-bg': v('bg'),
        'p-surface': v('surface'),
        'p-surface-2': v('surface-2'),
        'p-line': v('line'),
        'p-field': v('field-line'),
        'p-ink': v('ink'),
        'p-ink-2': v('ink-2'),
        'p-brand': v('brand'),
        'p-brand-ink': v('brand-ink'),
        'p-brand-2': v('brand-2'),
        'p-accent': v('accent'),
        'p-in': v('in'),
        'p-out': v('out'),
        'p-warn': v('warn'),
        'p-info': v('info'),
        'p-regua': v('regua'),
        'p-side': v('side'),
        'p-side-2': v('side-2'),
        'p-side-line': v('side-line'),
        'p-side-ink': v('side-ink'),
        'p-side-ink-2': v('side-ink-2'),
        'p-side-active': v('side-active'),
        'p-side-active-ink': v('side-active-ink'),
        'p-side-in': v('side-in'),
        'p-side-warn': v('side-warn'),
        // só nas notas (.notas-tema)
        'n-side': 'var(--n-side)',
        'n-hover': 'var(--n-hover)',
        'n-pick': 'var(--n-pick)',
        'n-pick-off': 'var(--n-pick-off)',
        'n-accent': 'var(--n-accent)',
        'n-accent-ink': 'var(--n-accent-ink)',
        'n-link': 'var(--n-link)',
      },
      borderRadius: {
        card: '20px', // cartão e folha
        ctl: '10px', // botão e campo
        pill: '999px', // pílula e selo
      },
      fontFamily: {
        sans: ['var(--font-sans-app)', 'Instrument Sans', 'system-ui', 'sans-serif'],
        serif: ['var(--font-serif-app)', 'Instrument Serif', 'Georgia', 'serif'],
      },
      fontSize: {
        // escala do design.md: 12 apoio, 13 legenda, 15 corpo, 17 destaque, 20 título de bloco
        xs: ['12px', '16px'],
        sm: ['13px', '18px'],
        base: ['15px', '22px'],
        lg: ['17px', '24px'],
        xl: ['20px', '26px'],
      },
      boxShadow: {
        float: '0 12px 32px rgba(10, 20, 15, 0.18)',
      },
      maxWidth: {
        page: '1264px' // 1200 de conteúdo + 2 x 32 de margem,
      },
    },
  },
  plugins: [],
}
