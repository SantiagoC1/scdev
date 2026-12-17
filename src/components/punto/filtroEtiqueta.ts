const APERTURA = '[WHATSAPP'
const ETIQUETA_COMPLETA = /^\[WHATSAPP\s*(?::([^\]]*))?\]/i

/**
 * Saca del texto la etiqueta [WHATSAPP] o [WHATSAPP: resumen para el equipo], aunque llegue partida entre fragmentos
 * del stream ("[WHAT" + "SAPP: Rubro…" + "]"). Retiene solo lo que todavía puede ser una etiqueta; si el stream termina
 * con una a medias, esa cola se descarta (nunca se muestra cruda).
 */
export function crearFiltroEtiqueta() {
  let retenido = ''
  let vista = false
  let resumen = ''

  return {
    /** Devuelve el texto que ya es seguro mostrar. */
    push(fragmento: string): string {
      let t = retenido + fragmento
      let visible = ''
      retenido = ''
      for (;;) {
        const i = t.toUpperCase().indexOf(APERTURA)
        if (i < 0) {
          let k = Math.min(t.length, APERTURA.length - 1)
          while (k > 0 && !APERTURA.startsWith(t.slice(-k).toUpperCase())) k--
          retenido = t.slice(t.length - k)
          return visible + t.slice(0, t.length - k)
        }
        visible += t.slice(0, i)
        t = t.slice(i)
        const m = t.match(ETIQUETA_COMPLETA)
        if (m) {
          vista = true
          resumen = (m[1] ?? '').trim() || resumen
          t = t.slice(m[0].length)
        } else if (/^\[WHATSAPP\s*(:[^\]]*)?$/i.test(t)) {
          retenido = t // todavía no llegó el "]"
          return visible
        } else {
          visible += t.slice(0, APERTURA.length) // "[WHATSAPPX…": no era la etiqueta
          t = t.slice(APERTURA.length)
        }
      }
    },
    /** Al terminar el stream: descarta la cola parcial. Un resumen sin cerrar deja el botón, pero sin resumen. */
    fin(): string {
      if (/^\[WHATSAPP\s*:/i.test(retenido)) vista = true
      retenido = ''
      return ''
    },
    /** true si la etiqueta apareció (el widget puede mostrar el botón de WhatsApp). */
    get vista() {
      return vista
    },
    /** Lo que venía dentro de [WHATSAPP: …], o '' si no hubo resumen. */
    get resumen() {
      return resumen
    },
  }
}
