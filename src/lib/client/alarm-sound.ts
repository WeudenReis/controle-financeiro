// O toque do despertador com o app aberto. Feito aqui mesmo, sem arquivo de som.
// O navegador só deixa tocar depois de algum toque na página; sem isso, fica só o aviso na tela.
const NOTES = [880, 1108, 1318]
const EVERY_MS = 1500

export function startAlarm(): () => void {
  let ctx: AudioContext
  try {
    ctx = new AudioContext()
  } catch {
    return () => undefined
  }
  const play = () => {
    if (ctx.state !== 'running') return void ctx.resume().catch(() => undefined)
    NOTES.forEach((hz, i) => {
      const at = ctx.currentTime + i * 0.18
      const tone = ctx.createOscillator()
      const volume = ctx.createGain()
      tone.frequency.value = hz
      volume.gain.setValueAtTime(0.0001, at)
      volume.gain.exponentialRampToValueAtTime(0.35, at + 0.02)
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.32)
      tone.connect(volume).connect(ctx.destination)
      tone.start(at)
      tone.stop(at + 0.34)
    })
  }
  play()
  const timer = window.setInterval(play, EVERY_MS)
  return () => {
    window.clearInterval(timer)
    void ctx.close().catch(() => undefined)
  }
}
