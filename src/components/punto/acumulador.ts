import { crearFiltroEtiqueta } from './filtroEtiqueta.ts'

export const SOLO_ETIQUETA = 'Dale, te paso con el equipo.'

/** Evento del stream de /api/punto. `reemplazar` lo manda el servidor cuando bloquea un monto fuera de la lista vigente. */
export interface EventoPunto {
  delta?: string
  reemplazar?: string
  error?: string
}

/**
 * Arma el texto de la respuesta a partir de los eventos del stream, sin la etiqueta [WHATSAPP] (que llega partida o no).
 * Con `reemplazar` borra todo lo mostrado hasta ese momento y deja el texto de seguridad: no se concatena.
 */
export function crearAcumulador() {
  let filtro = crearFiltroEtiqueta()
  let texto = ''
  let whatsapp = false
  let resumen = ''
  return {
    /** Aplica un evento. Devuelve null si no cambia nada; `visible` indica que llegó texto nuevo (abre la boca de Punto). */
    aplicar(ev: EventoPunto): { texto: string; whatsapp: boolean; resumen: string; visible: boolean } | null {
      if (typeof ev.reemplazar === 'string') {
        filtro = crearFiltroEtiqueta()
        const visible = filtro.push(ev.reemplazar)
        filtro.fin()
        texto = visible
        whatsapp = filtro.vista
        resumen = filtro.resumen
        return { texto, whatsapp, resumen, visible: true }
      }
      if (!ev.delta) return null
      const visible = filtro.push(ev.delta)
      texto += visible
      whatsapp = whatsapp || filtro.vista
      resumen = filtro.resumen
      return { texto, whatsapp, resumen, visible: !!visible }
    },
    /** Fin del stream: descarta una etiqueta a medias. */
    fin() {
      filtro.fin()
      const conBoton = whatsapp || filtro.vista
      // A veces el modelo contesta solo con la etiqueta: sin este texto el widget lo tomaría por un error de conexión.
      if (conBoton && !texto.trim()) texto = SOLO_ETIQUETA
      return { texto, whatsapp: conBoton, resumen }
    },
    get texto() {
      return texto
    },
    get whatsapp() {
      return whatsapp || filtro.vista
    },
  }
}
