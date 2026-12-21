// O iPhone só abre o teclado dentro do toque. O editor ainda está montando nessa hora: um campo invisível
// segura o teclado aberto, e o que for digitado nele passa para a nota quando o editor fica pronto.
let held: HTMLTextAreaElement | null = null

export function holdKeyboard() {
  held?.remove()
  const el = document.createElement('textarea')
  el.setAttribute('aria-hidden', 'true')
  el.style.cssText = 'position:fixed;top:40%;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0'
  document.body.appendChild(el)
  el.focus({ preventScroll: true })
  held = el
}

// Chamar depois de o editor receber o foco (antes disso o teclado fecharia).
export function takeHeldText(): string {
  const text = held?.value.replace(/\n/g, ' ') ?? ''
  held?.remove()
  held = null
  return text
}
