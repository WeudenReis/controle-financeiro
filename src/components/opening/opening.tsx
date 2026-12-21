// Abertura do app: o P e a barrinha do ícone, uma vez por sessão (abrir o app, não trocar de tela).
// É HTML e CSS puros, desenhados antes do JavaScript, para cobrir o carregamento sem atrasá-lo.
// Sem o script (ou com movimento reduzido) a cobertura nem aparece.
export const OPENING_KEY = 'poupi-aberto'
export const OPENING_EVENT = 'poupi:aberto'
const OPENING_MS = 1500
export const OPENING_COLOR = '#12211b'

const script = `(function(){var d=document.documentElement;try{
if(sessionStorage.getItem('${OPENING_KEY}')||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
sessionStorage.setItem('${OPENING_KEY}','1')}catch(e){return}
d.setAttribute('data-abrindo','');
document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.content='${OPENING_COLOR}'});
setTimeout(function(){d.removeAttribute('data-abrindo');dispatchEvent(new Event('${OPENING_EVENT}'))},${OPENING_MS})})()`

export function Opening() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: script }} />
      <div className="abertura" aria-hidden>
        <svg viewBox="138 94 236 328" width="118" height="164">
          <path
            className="abertura-p"
            transform="translate(163.4 381) scale(.3986 -.3986)"
            d="M34 0Q19 0 19 11Q19 20 32 23L55 27Q76 31 82 38Q89 45 89 66V654Q89 675 82 682Q76 689 55 693L32 697Q19 700 19 709Q19 720 34 720H243Q302 720 347 694Q392 669 417 624Q442 579 442 520Q442 463 417 419Q392 375 348 350Q304 326 246 326H174Q160 326 160 312V70Q160 49 168 42Q176 34 204 29L241 23Q252 21 252 12Q252 0 237 0ZM160 406Q160 351 227 351Q292 351 330 397Q367 443 367 523Q367 605 329 650Q291 695 221 695Q160 695 160 655Z"
          />
          <clipPath id="abertura-trilho">
            <rect x="138" y="395" width="236" height="27" rx="13.5" />
          </clipPath>
          <g clipPath="url(#abertura-trilho)">
            <rect className="abertura-trilho" x="138" y="395" width="236" height="27" />
            <rect className="abertura-barra" x="138" y="395" width="236" height="27" />
          </g>
        </svg>
      </div>
    </>
  )
}
