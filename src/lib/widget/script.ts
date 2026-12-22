// O widget que ele cola no app Scriptable do iPhone. Fica de propósito pequeno: baixa o desenho pronto e mostra.
// Tudo o que muda (cores, textos, contas) mora no servidor, então melhorar o widget não exige colar de novo.
const BODY = `
const familia = ['small', 'large'].includes(config.widgetFamily) ? config.widgetFamily : 'medium'
const arquivos = FileManager.local()
const copia = arquivos.joinPath(arquivos.cacheDirectory(), 'poupi-' + familia + '.png')
const DIA = 24 * 60 * 60 * 1000

const widget = new ListWidget()
widget.backgroundColor = new Color('#12211b')
widget.url = SITE + '/dashboard'
widget.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000)

function aviso(texto) {
  widget.setPadding(16, 16, 16, 16)
  const linha = widget.addText(texto)
  linha.font = Font.mediumSystemFont(14)
  linha.textColor = new Color('#eef2ee')
}

async function baixar() {
  const tela = Device.screenSize()
  const pedido = new Request(SITE + '/api/widget/image?familia=' + familia + '&tela=' + tela.width + 'x' + tela.height)
  pedido.headers = { Authorization: 'Bearer ' + CODIGO }
  pedido.timeoutInterval = 20
  const dados = await pedido.load()
  const status = pedido.response.statusCode
  if (status === 401) return null
  const imagem = status === 200 ? Image.fromData(dados) : null
  if (!imagem) throw new Error('sem desenho')
  arquivos.write(copia, dados)
  return imagem
}

try {
  const imagem = await baixar()
  if (imagem) {
    widget.setPadding(0, 0, 0, 0)
    widget.addImage(imagem)
  } else {
    if (arquivos.fileExists(copia)) arquivos.remove(copia)
    aviso('Widget desligado. Coloque de novo em Ajustes, no Poupi.')
  }
} catch (erro) {
  // sem internet: mostra o último desenho; velho demais, avisa em vez de enganar
  const idade = arquivos.fileExists(copia) ? Date.now() - arquivos.modificationDate(copia).getTime() : Infinity
  if (idade < DIA) {
    widget.setPadding(0, 0, 0, 0)
    widget.addImage(arquivos.readImage(copia))
  } else {
    aviso('Sem conexão com o Poupi.')
  }
}

if (config.runsInWidget) Script.setWidget(widget)
else await widget.presentMedium()
Script.complete()
`

export function widgetScript(site: string, code: string): string {
  return `// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-green; icon-glyph: piggy-bank;
// Widget do Poupi. O código abaixo só baixa este desenho; para trocar ou desligar, abra Ajustes no Poupi.
const SITE = ${JSON.stringify(site)}
const CODIGO = ${JSON.stringify(code)}
${BODY}`
}
