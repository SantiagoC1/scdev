import { crearFiltroEtiqueta } from '../../../src/components/punto/filtroEtiqueta.ts'
import type { EventoValidado } from './montos.ts'

/**
 * Cuándo puede Punto ofrecer WhatsApp (botón y pregunta de cierre). El prompt lo pide, pero lo decide el código:
 * - si la persona pide hablar con el equipo o un presupuesto, o contesta que sí a la oferta: siempre;
 * - si ya se ofreció en la conversación: no;
 * - en cualquier otro caso: solo si ya describió qué necesita, es decir, si la etiqueta trae Rubro y Alcance y ese rubro
 *   aparece en lo que escribió la persona. Una consulta suelta de catálogo nunca llega a cumplirlo.
 */

interface Turno {
  role: 'user' | 'assistant'
  content: string
}

const MARCA = '[WHATSAPP]'

/** ¿Esta pregunta "¿…?" invita a seguir por WhatsApp o con el equipo? */
function esInvitacion(pregunta: string): boolean {
  const t = pregunta.toLowerCase()
  if (/(segu\w+|sig\w+|habl\w+|charl\w+|escrib\w+|avanz\w+|continu\w+|revis\w+|consult\w+|ve(mos|amos|rlo)|coordin\w+)[^.?!]*\b(por whatsapp|con el equipo)/.test(t)) return true
  if (/\bte (paso|pase|pasamos|derivo|derive|derivamos) con el equipo/.test(t)) return true
  return /el equipo te |propuesta|presupuesto|cotizaci|\bte (paso|pase) /.test(t)
}

const RE_PREGUNTA = /¿[^¿?]*\?/g
const RE_INVITACION_SUELTA = /(^|[.!]\s+)((?:te paso con el equipo|podemos seguir por whatsapp|podés escribir\w* (?:al equipo )?por whatsapp|seguimos por whatsapp|si querés (?:avanzar|seguir)[^.!?\n]*por whatsapp)[^.!?\n]*[.!]?)/gi

/** Saca de un texto las preguntas y frases que invitan a WhatsApp o al equipo. "Eso lo define el equipo." se queda. */
export function sinInvitaciones(texto: string): string {
  return texto
    .replace(RE_PREGUNTA, (p) => (esInvitacion(p) ? '' : p))
    .replace(RE_INVITACION_SUELTA, '$1')
}

const RE_PIDE = new RegExp(
  [
    String.raw`hablar con (el equipo|alguien|una persona|un humano)`,
    String.raw`que me (contacten|llamen|escriban)`,
    String.raw`\b(contactarme|contactarlos|c[oó]mo los contacto)\b`,
    String.raw`\b(quiero|quisiera|necesito|p[aá]same|me pasan|me pas[aá]s|me hacen|me hac[eé]s|me arman|me arm[aá]s|mandame|me mandan) (que me (pasen|manden|hagan) )?(un |una |el |la )?(presupuesto|cotizaci[oó]n|propuesta)`,
    String.raw`\bcotizame\b`,
    String.raw`\b(seguir|sigamos|seguimos|hablar|hablemos|escribir(les)?) por (whatsapp|wsp)`,
    String.raw`\b(p[aá]same|me pasan|me pas[aá]s|tienen) (el |su |un )?(n[uú]mero|whatsapp|wsp)`,
  ].join('|'),
  'i',
)
const RE_SI = /^\s*(s[ií]+|dale|de una|bueno|ok(ey)?|obvio|claro|perfecto|genial|vamos)([\s,.!]+(dale|por favor|porfa|gracias|s[ií]|me sirve|quiero|de una))*[\s.!]*$/i

const esOfertaPrevia = (m: Turno) =>
  m.role === 'assistant' && (m.content.includes(MARCA) || sinInvitaciones(m.content) !== m.content)

export type Politica = { modo: 'pedido' } | { modo: 'ya_ofrecido' } | { modo: 'si_describio'; dicho: string }

/** `ofrecidoAntes`: lo manda el cliente, por si la oferta quedó fuera de la ventana de historial. */
export function politicaDeOferta(historial: Turno[], ofrecidoAntes = false): Politica {
  const ultimo = historial[historial.length - 1]?.content ?? ''
  if (RE_PIDE.test(ultimo)) return { modo: 'pedido' }
  const anterior = historial[historial.length - 2]
  if (anterior && esOfertaPrevia(anterior) && RE_SI.test(ultimo)) return { modo: 'pedido' }
  if (ofrecidoAntes || historial.some(esOfertaPrevia)) return { modo: 'ya_ofrecido' }
  return { modo: 'si_describio', dicho: historial.filter((m) => m.role === 'user').map((m) => m.content).join(' ') }
}

const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
// Palabras que nombran lo que vende SCdev o un negocio cualquiera: por sí solas no dicen de qué rubro es la persona.
const NO_ES_RUBRO = new Set('web webs pagina sitio landing esencial presencia corporativo sistema plataforma medida turnera turnos turno reservas online mantenimiento hosting plan automatizacion procesos negocio empresa emprendimiento pyme proyecto servicio'.split(' '))

/** true si el resumen de la etiqueta trae Rubro y Alcance, y el rubro sale de lo que escribió la persona. */
export function describio(resumen: string, dicho: string): boolean {
  const rubro = resumen.match(/rubro:\s*([^.\n]+)/i)?.[1] ?? ''
  if (!/alcance:\s*[^\s.]/i.test(resumen)) return false
  const texto = normalizar(dicho)
  return normalizar(rubro)
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length >= 3 && !NO_ES_RUBRO.has(p))
    .some((p) => texto.includes(p.slice(0, 5)))
}

const SIN_TEXTO = {
  ya_ofrecido: 'Eso lo ves con el equipo desde el botón de WhatsApp que te dejé más arriba.',
  si_describio: 'Eso lo define el equipo. Si me contás de qué rubro es tu negocio y qué necesitás, te oriento.',
}

/**
 * Aplica la política al stream ya validado. Lo que no es invitación sale frase por frase; desde la primera invitación se
 * retiene hasta el final, cuando ya llegó la etiqueta con el resumen y se sabe si corresponde mostrarla.
 */
export async function* aplicarPolitica(fuente: AsyncIterable<EventoValidado>, politica: Politica): AsyncGenerator<EventoValidado> {
  if (politica.modo === 'pedido') {
    let todo = ''
    for await (const ev of fuente) {
      yield ev
      if ('reemplazar' in ev) return
      todo += ev.delta
    }
    if (!/\[WHATSAPP/i.test(todo)) yield { delta: '\n[WHATSAPP]' }
    return
  }

  const filtro = crearFiltroEtiqueta()
  let buf = ''
  let retenido = ''
  let emitido = ''
  for await (const ev of fuente) {
    if ('reemplazar' in ev) {
      yield { reemplazar: 'Eso lo define el equipo.' }
      return
    }
    buf += filtro.push(ev.delta)
    let fin = 0
    for (const m of buf.matchAll(/[.?!]+["')\]]*\s|\n/g)) fin = (m.index ?? 0) + m[0].length
    if (!fin) continue
    const frase = buf.slice(0, fin)
    buf = buf.slice(fin)
    if (retenido || sinInvitaciones(frase) !== frase) retenido += frase
    else if (emitido || frase.trim()) {
      emitido += frase
      yield { delta: frase }
    }
  }
  filtro.fin()
  const resto = retenido + buf
  if (politica.modo === 'si_describio' && filtro.vista && describio(filtro.resumen, politica.dicho)) {
    yield { delta: `${resto}\n[WHATSAPP: ${filtro.resumen}]` }
    return
  }
  const limpio = sinInvitaciones(resto)
  if (limpio.trim()) yield { delta: limpio }
  else if (!emitido.trim()) yield { delta: SIN_TEXTO[politica.modo] }
}
