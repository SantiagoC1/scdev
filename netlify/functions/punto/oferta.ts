import { crearFiltroEtiqueta } from '../../../src/components/punto/filtroEtiqueta.ts'
import type { EventoValidado } from './montos.ts'

/**
 * Cuándo puede Punto ofrecer WhatsApp. El prompt lo pide, pero el modelo no siempre lo cumple: esto lo decide el código.
 * No se ofrece (ni botón ni pregunta de cierre) si ya se ofreció en la conversación, o si la persona solo preguntó un
 * precio del catálogo. En los dos casos se vuelve a ofrecer si la persona lo pide, o si contesta que sí a la oferta.
 */

interface Turno {
  role: 'user' | 'assistant'
  content: string
}

const MARCA = '[WHATSAPP]'

/** ¿Esta oración (una pregunta "¿…?" o una frase) invita a seguir por WhatsApp o con el equipo? */
function esInvitacion(oracion: string): boolean {
  const t = oracion.toLowerCase()
  if (/(segu\w+|sig\w+|habl\w+|charl\w+|escrib\w+|avanz\w+|continu\w+|ve(mos|amos|rlo)|coordin\w+)[^.?!]*\b(por whatsapp|con el equipo)/.test(t)) return true
  if (/\bte (paso|pase|pasamos|derivo|derive|derivamos) con el equipo/.test(t)) return true
  if (!t.startsWith('¿')) return false
  return /el equipo te |propuesta|presupuesto|cotizaci|\bte (paso|pase) /.test(t)
}

const RE_PREGUNTA = /¿[^¿?]*\?/g
const RE_INVITACION_SUELTA = /(^|[.!]\s+)((?:te paso con el equipo|podemos seguir por whatsapp|podés escribir\w* (?:al equipo )?por whatsapp|seguimos por whatsapp)[^.!?\n]*[.!]?)/gi

/** Saca de un texto las preguntas y frases que invitan a WhatsApp o al equipo. "Eso lo define el equipo." se queda. */
export function sinInvitaciones(texto: string): string {
  return texto
    .replace(RE_PREGUNTA, (p) => (esInvitacion(p) ? '' : p))
    .replace(RE_INVITACION_SUELTA, '$1')
}

const RE_PIDE = /presupuest|cotiz|\bpropuesta|hablar con (el equipo|alguien|una persona|un humano)|que me (contacten|llamen|escriban)|\bcontact(o|arme|arlos)\b|pas(ame|arme|ame) (con|el)|(seguir|sigamos|seguimos|hablar|hablemos|escribir(les)?) por (whatsapp|wsp)|(el|su|un) (n[uú]mero|whatsapp|wsp)\b/i
const RE_SI = /^\s*(s[ií]+|dale|de una|bueno|ok(ey)?|obvio|claro|perfecto|genial|vamos)([\s,.!]+(dale|por favor|porfa|gracias|s[ií]|me sirve|quiero|de una))*[\s.!]*$/i

const RE_CUANTO = /cu[aá]nto (sale|salen|cuesta|cuestan|vale|valen|est[aá])|qu[eé] precio|precio de/i
const RE_CATALOGO = /mantenimiento|hora (adicional|extra)|landing|presencia web|sitio (web )?corporativo|sistema a medida|automatizaci|\bbots?\b/i
const RE_PLAZO_O_ANTICIPO = /cu[aá]nto (tarda|tardan|demora|demoran)|en cu[aá]nto tiempo|\banticipo\b/i
const RE_SOLO_EQUIPO = /hosting|dominio|descuento|cuotas|medios? de pago|factura|fecha|garant[ií]a/i

const esOfertaPrevia = (m: Turno) =>
  m.role === 'assistant' && (m.content.includes(MARCA) || sinInvitaciones(m.content) !== m.content)

export type Politica = { ofrecer: true } | { ofrecer: false; motivo: 'ya_ofrecido' | 'precio_suelto' }

/** `ofrecidoAntes`: lo manda el cliente, por si la oferta quedó fuera de la ventana de historial. */
export function politicaDeOferta(historial: Turno[], ofrecidoAntes = false): Politica {
  const ultimo = historial[historial.length - 1]?.content ?? ''
  if (RE_PIDE.test(ultimo)) return { ofrecer: true }
  const anterior = historial[historial.length - 2]
  if (anterior && esOfertaPrevia(anterior) && RE_SI.test(ultimo)) return { ofrecer: true }
  if (ofrecidoAntes || historial.some(esOfertaPrevia)) return { ofrecer: false, motivo: 'ya_ofrecido' }
  if (((RE_CUANTO.test(ultimo) && RE_CATALOGO.test(ultimo)) || RE_PLAZO_O_ANTICIPO.test(ultimo)) && !RE_SOLO_EQUIPO.test(ultimo)) return { ofrecer: false, motivo: 'precio_suelto' }
  return { ofrecer: true }
}

const SIN_TEXTO = {
  ya_ofrecido: 'Eso lo ves con el equipo desde el botón de WhatsApp que te dejé más arriba.',
  precio_suelto: 'Eso lo define el equipo.',
}

/**
 * Filtra el stream ya validado cuando no se puede ofrecer: saca la etiqueta y las invitaciones, frase por frase.
 * Si la defensa de precios reemplazó la respuesta, el texto de seguridad también sale sin botón ni pregunta.
 */
export async function* aplicarPolitica(fuente: AsyncIterable<EventoValidado>, politica: Politica): AsyncGenerator<EventoValidado> {
  if (politica.ofrecer) {
    yield* fuente
    return
  }
  const filtro = crearFiltroEtiqueta()
  let buf = ''
  let emitioAlgo = false
  for await (const ev of fuente) {
    if ('reemplazar' in ev) {
      yield { reemplazar: 'Eso lo define el equipo.' }
      return
    }
    buf += filtro.push(ev.delta)
    let fin = 0
    for (const m of buf.matchAll(/[.?!]+["')\]]*\s|\n/g)) fin = (m.index ?? 0) + m[0].length
    if (!fin) continue
    const limpio = sinInvitaciones(buf.slice(0, fin))
    buf = buf.slice(fin)
    if (!limpio || (!emitioAlgo && !limpio.trim())) continue
    emitioAlgo ||= !!limpio.trim()
    yield { delta: limpio }
  }
  filtro.fin()
  const cola = sinInvitaciones(buf)
  if (cola.trim()) yield { delta: cola }
  else if (!emitioAlgo) yield { delta: SIN_TEXTO[politica.motivo] }
}
