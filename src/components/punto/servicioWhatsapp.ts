import { SERVICIOS } from '../../data/servicios.ts'
import type { Mensaje } from './usePuntoChat'

// Cómo se menciona cada servicio en una conversación. Los nombres salen de SERVICIOS; acá solo van las palabras clave.
const PALABRAS: Record<string, RegExp> = {
  'presencia-web-esencial': /presencia web|(?<!turnera )esencial/gi,
  'landing-page-profesional': /landing/gi,
  'sitio-web-corporativo': /corporativ/gi,
  'sistema-a-medida': /sistema|plataforma/gi,
  'automatizacion-whatsapp': /bot de whatsapp|\bbot\b/gi,
  'automatizacion-de-procesos': /automatizaci[oó]n de procesos|reportes autom/gi,
}

const TURNERA = { id: 'turnera', nombre: 'Turnera / sistema de reservas' }

/**
 * Servicio del que se habló, mirando la conversación de atrás para adelante: gana el último servicio mencionado.
 * Devuelve null si no se nombró ninguno (el mensaje de WhatsApp sale sin la parte "Me interesa").
 */
export function servicioDeConversacion(mensajes: Mensaje[]): { id: string; nombre: string } | null {
  for (let i = mensajes.length - 1; i >= 0; i--) {
    const m = mensajes[i]
    if (m.error) continue
    // Las turneras no son un servicio del catálogo. Ganan sobre "sistema", salvo que se hable de una plataforma a medida.
    if (/turnera|sistema de (turnos|reservas)/i.test(m.texto) && !/a medida/i.test(m.texto)) return TURNERA
    let mejor: { id: string; pos: number } | null = null
    for (const [id, re] of Object.entries(PALABRAS)) {
      re.lastIndex = 0
      let hit: RegExpExecArray | null
      while ((hit = re.exec(m.texto))) if (!mejor || hit.index > mejor.pos) mejor = { id, pos: hit.index }
    }
    if (mejor) {
      const s = SERVICIOS.find((x) => x.id === mejor!.id)
      if (s) return { id: s.id, nombre: s.nombre }
    }
  }
  return null
}

/** El resumen más reciente que escribió Punto en la conversación, o '' si no hubo. */
export function resumenDeConversacion(mensajes: Mensaje[]): string {
  for (let i = mensajes.length - 1; i >= 0; i--) if (mensajes[i].resumen) return mensajes[i].resumen!
  return ''
}

/** Mensaje que se precarga en WhatsApp. La persona lo ve y lo puede editar antes de abrirlo. */
export function textoWhatsApp(servicio: { nombre: string } | null, resumen = ''): string {
  const base = 'Hola, vengo de hablar con Punto en la web.'
  const intro = servicio ? `${base} Me interesa: ${servicio.nombre}.` : base
  const detalle = resumen
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500)
    .replace(/\s*(Rubro|Alcance|Funcionalidades):/g, '\n$1:')
    .trim()
  return detalle ? `${intro}\n\n${detalle}` : intro
}
