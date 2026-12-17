import { PRICE_MAP, PLAN_MAP, MANT_MAP, TURNERA_MAP, HORA_EXTRA_KEY } from '../../../src/data/precios.ts'

/**
 * Defensa de precios: Punto solo puede nombrar montos que existen en la lista vigente (los "desde" de los servicios,
 * el mínimo y el máximo de cada plan de mantenimiento y de cada turnera, el Plan Presencia y la hora adicional; salen de la config en vivo o del respaldo).
 */

/** Lo que ve la persona cuando se bloquea una respuesta. La etiqueta [WHATSAPP] se convierte en el botón. */
export const RESPUESTA_SEGURA = 'Eso lo define el equipo. ¿Querés seguir por WhatsApp?\n[WHATSAPP]'

export function montosVigentes(precios: Record<string, string>): Set<number> {
  const claves: string[] = [...Object.values(PRICE_MAP), ...Object.values(PLAN_MAP), HORA_EXTRA_KEY, ...Object.values(MANT_MAP).flatMap((k) => [k.min, k.max]), ...Object.values(TURNERA_MAP).flatMap((k) => [k.min, k.max])]
  const montos = new Set<number>()
  for (const c of claves) {
    const n = Number(String(precios[c] ?? '').replace(/\D/g, ''))
    if (n) montos.add(n)
  }
  return montos
}

/** "30.000" → 30000, "1.500.000" → 1500000, "30.0" → 30, "1,5" → 1.5. Si no se puede interpretar: NaN (cuenta como inválido). */
function aNumero(s: string): number {
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''))
  const conCentavos = s.match(/^(\d{1,3}(?:\.\d{3})+),\d{1,2}$/)
  if (conCentavos) return Number(conCentavos[1].replace(/\./g, ''))
  return Number(s.replace(',', '.'))
}

const ESPACIOS = String.raw`[    ]`
// "$ 30 000" → "$ 30000": los grupos de miles con espacio se juntan, pero solo detrás de un "$".
const RE_MILES_ESPACIO = new RegExp(String.raw`(\$\s?\d{1,3})((?:${ESPACIOS}\d{3})+)(?!\d)`, 'g')
// Un monto lleva "$" adelante o una palabra de monto detrás (mil, k, millón, pesos). Un número suelto ("3 a 5 días", "20 %") no es un monto.
const RE_MONTO = /(\$\s?)?(\d[\d.,]*\d|\d)(?:\s?(mil|k|mill[oó]n(?:es)?|pesos)\b)?/gi

/** Montos en pesos que menciona el texto: "$30.000", "$ 30000", "30 mil", "30k", "30.000 pesos", "$30.0" (cortado), "1,5 millones". */
export function extraerMontos(texto: string): { texto: string; valor: number }[] {
  const t = texto.replace(RE_MILES_ESPACIO, (_m, a: string, resto: string) => a + resto.replace(/[    ]/g, ''))
  const montos: { texto: string; valor: number }[] = []
  for (const m of t.matchAll(RE_MONTO)) {
    const [crudo, signo, cifra, sufijo] = m
    if (!signo && !sufijo) continue
    let valor = aNumero(cifra)
    const s = (sufijo ?? '').toLowerCase()
    if (s === 'mil' || s === 'k') valor *= 1000
    else if (s.startsWith('mill')) valor *= 1_000_000
    montos.push({ texto: crudo.trim(), valor })
  }
  return montos
}

/** Primer monto del texto que no está en la lista vigente, o null si todos son válidos. */
export function montoInvalido(texto: string, validos: Set<number>): string | null {
  for (const m of extraerMontos(texto)) if (!validos.has(m.valor)) return m.texto
  return null
}

/** Fin de la última frase completa: un . ? ! seguido de espacio, o un salto de línea. "$80.000" no corta (el punto va pegado a un dígito). */
function finDeFrase(buf: string): number {
  let fin = 0
  for (const m of buf.matchAll(/[.?!]+["')\]]*\s|\n/g)) fin = (m.index ?? 0) + m[0].length
  return fin
}

export type EventoValidado = { delta: string } | { reemplazar: string }

/**
 * Deja pasar el stream frase por frase. Una frase se emite recién cuando está completa y sus montos son válidos, así un
 * monto que todavía se está escribiendo ("$30" y después ".000") nunca sale a medias. Al terminar, el texto completo se
 * revisa de nuevo (cola sin punto, montos partidos entre frases): si algo inválido se escapó, se emite `reemplazar` y el
 * cliente borra lo mostrado. Ante un monto inválido se corta la lectura del proveedor.
 */
export async function* validarPorFrase(fuente: AsyncIterable<string>, validos: Set<number>): AsyncGenerator<EventoValidado> {
  let buf = ''
  let emitido = ''
  for await (const trozo of fuente) {
    buf += trozo
    const fin = finDeFrase(buf)
    if (!fin) continue
    const frase = buf.slice(0, fin)
    buf = buf.slice(fin)
    if (montoInvalido(frase, validos)) {
      yield { reemplazar: RESPUESTA_SEGURA }
      return
    }
    emitido += frase
    yield { delta: frase }
  }
  if (montoInvalido(emitido + buf, validos)) {
    yield { reemplazar: RESPUESTA_SEGURA }
    return
  }
  if (buf) yield { delta: buf }
}
