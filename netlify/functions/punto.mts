import { armarConocimiento } from './punto/conocimiento.ts'
import { obtenerPrecios } from './punto/config.ts'
import { revisarLimites } from './punto/limite.ts'
import { origenPermitido } from './punto/origen.ts'
import { montosVigentes, validarPorFrase } from './punto/montos.ts'
import { aplicarPolitica, politicaDeOferta } from './punto/oferta.ts'
import { SYSTEM_PROMPT } from './punto/prompt.ts'

export const config = { path: '/api/punto' }

/**
 * Cadena de proveedores: Groq → Gemini → Cloudflare Workers AI, los tres con API compatible con OpenAI.
 * Los ids de modelo vienen de variables de entorno (GROQ_MODEL, GEMINI_MODEL, CLOUDFLARE_MODEL):
 * un proveedor sin clave o sin modelo se saltea. GROQ_/GEMINI_/CLOUDFLARE_REASONING_EFFORT (opcional) se reenvía como reasoning_effort.
 * Los precios del prompt salen de la config en vivo (Apps Script, caché de 10 min, con respaldo): ver punto/config.ts.
 *
 * Formato hacia el cliente (SSE): `data: {"delta":"texto"}\n\n` … `data: [DONE]\n\n`.
 * Solo se reenvía choices[0].delta.content: los campos de razonamiento (reasoning, reasoning_content, thought…) se descartan.
 */

const TIMEOUT_MS = 5000 // por proveedor, hasta el primer fragmento de contenido
const MAX_MENSAJES = 16 // alcanza para calificar en 4 o 5 idas y vueltas sin perder el rubro
const MAX_CARACTERES = 500
const MAX_BODY_BYTES = 64_000 // 16 mensajes, con margen para acentos y escapes del JSON

const ETIQUETA_OFRECIDA = '[WHATSAPP]'
const AVISO_YA_OFRECIDO = `

ESTADO DE ESTA CONVERSACIÓN
Ya le ofreciste a esta persona seguir por WhatsApp y tiene el botón en pantalla. No la vuelvas a invitar, ni con otras palabras ("¿avanzamos con el equipo?"), ni pongas la etiqueta. Excepciones: que en su último mensaje pida un presupuesto o hablar con el equipo, o que pregunte algo que solo el equipo puede confirmar.`

interface Proveedor {
  nombre: string
  url: string
  key: string
  model: string
  effort: string
  /**
   * Pide la respuesta completa y la entrega en fragmentos. Cloudflare Workers AI manda en el stream los tokens
   * puramente numéricos como número JSON (`"content":1`, y "000" llegaría como 0): se perdían o se alteraban los
   * montos y plazos ("desde $.000", "entre  y  meses"). Sin streaming el texto llega como string y no se pierde nada.
   */
  sinStream?: boolean
}

function proveedores(): Proveedor[] {
  const e = process.env
  const lista: Proveedor[] = [
    { nombre: 'groq', url: 'https://api.groq.com/openai/v1/chat/completions', key: e.GROQ_API_KEY ?? '', model: e.GROQ_MODEL ?? '', effort: e.GROQ_REASONING_EFFORT ?? '' },
    {
      nombre: 'gemini',
      url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      key: e.GEMINI_API_KEY ?? '',
      model: e.GEMINI_MODEL ?? '',
      effort: e.GEMINI_REASONING_EFFORT ?? '',
    },
    {
      nombre: 'cloudflare',
      url: `https://api.cloudflare.com/client/v4/accounts/${e.CLOUDFLARE_ACCOUNT_ID ?? ''}/ai/v1/chat/completions`,
      key: e.CLOUDFLARE_API_TOKEN ?? '',
      model: e.CLOUDFLARE_MODEL ?? '',
      effort: e.CLOUDFLARE_REASONING_EFFORT ?? '',
      sinStream: true,
    },
  ]
  return lista.filter((p) => p.key && p.model && (p.nombre !== 'cloudflare' || e.CLOUDFLARE_ACCOUNT_ID))
}

interface MensajeIA {
  role: 'user' | 'assistant'
  content: string
}

function limpiarHistorial(mensajes: unknown): MensajeIA[] {
  if (!Array.isArray(mensajes)) return []
  return mensajes
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_MENSAJES)
    .map((m) => {
      const texto = m.content as string
      // La marca va al final: se conserva aunque el texto se recorte.
      const marca = m.role === 'assistant' && texto.endsWith(ETIQUETA_OFRECIDA) ? `\n${ETIQUETA_OFRECIDA}` : ''
      return { role: m.role as 'user' | 'assistant', content: texto.slice(0, MAX_CARACTERES) + marca }
    })
}

/**
 * Lee el SSE de un proveedor y entrega solo los fragmentos no vacíos de delta.content.
 * Un stream que termina sin finish_reason ni [DONE] está cortado (p. ej. Gemini manda un 503 "high demand" a mitad
 * de respuesta como un JSON suelto): se lanza un error para no entregar una frase a medias como si fuera completa.
 */
async function* deltas(reader: ReadableStreamDefaultReader<Uint8Array>): AsyncGenerator<string> {
  const dec = new TextDecoder()
  let buf = ''
  let completo = false
  for (;;) {
    const { value, done } = await reader.read()
    buf += done ? '\n' : dec.decode(value, { stream: true })
    let i: number
    while ((i = buf.indexOf('\n')) >= 0) {
      const linea = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (!linea.startsWith('data:')) continue
      const dato = linea.slice(5).trim()
      if (dato === '[DONE]') return
      try {
        const eleccion = JSON.parse(dato)?.choices?.[0]
        if (eleccion?.finish_reason) completo = true
        const c = eleccion?.delta?.content
        if (typeof c === 'string' && c) yield c
      } catch {
        /* línea incompleta o no JSON: se ignora */
      }
    }
    if (done) break
  }
  if (!completo) throw new Error('stream_cortado')
}

/** Devuelve el stream con el primer fragmento ya leído, o null si hay que pasar al siguiente proveedor. */
async function intentar(
  p: Proveedor,
  mensajes: unknown[],
  cancelar: AbortSignal,
): Promise<{ primero: string; resto: AsyncGenerator<string> } | null> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  const alCancelar = () => ctl.abort()
  cancelar.addEventListener('abort', alCancelar)
  try {
    const r = await fetch(p.url, {
      method: 'POST',
      signal: ctl.signal,
      headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: p.model,
        messages: mensajes,
        max_tokens: 400, // la etiqueta [WHATSAPP: resumen] se escribe al final y no debe quedar cortada
        temperature: 0.6,
        stream: !p.sinStream,
        ...(p.effort ? { reasoning_effort: p.effort } : {}),
      }),
    })
    if (!r.ok || !r.body) {
      console.warn(`[punto] ${p.nombre}: HTTP ${r.status}`)
      await r.body?.cancel().catch(() => {})
      return null
    }
    if (p.sinStream) {
      const contenido = (await r.json())?.choices?.[0]?.message?.content
      const texto = typeof contenido === 'number' ? String(contenido) : contenido
      if (typeof texto !== 'string' || !texto.trim()) {
        console.warn(`[punto] ${p.nombre}: respuesta vacía`)
        return null
      }
      const trozos = texto.match(/(?:\S+\s*){1,3}/g) ?? [texto] // de a 3 palabras, para que el chat "hable" igual
      return {
        primero: trozos[0],
        resto: (async function* () {
          for (const t of trozos.slice(1)) yield t
        })(),
      }
    }
    const gen = deltas(r.body.getReader())
    const primero = await gen.next() // el plazo de 5 s cubre hasta el primer contenido
    if (primero.done) {
      console.warn(`[punto] ${p.nombre}: respuesta vacía`)
      return null
    }
    return { primero: primero.value, resto: gen }
  } catch (err) {
    console.warn(`[punto] ${p.nombre}: ${ctl.signal.aborted ? 'timeout' : (err as Error).name}`)
    return null
  } finally {
    clearTimeout(timer)
    cancelar.removeEventListener('abort', alCancelar)
  }
}

const json = (cuerpo: unknown, status: number) => Response.json(cuerpo, { status, headers: { 'Cache-Control': 'no-store' } })

/** Interruptor: PUNTO_ACTIVO=false apaga a Punto sin tocar código (cualquier otro valor, o sin definir, lo deja activo). */
/** Defensa de precios: solo PUNTO_VALIDAR_MONTOS=false la apaga (para medir latencia). */
const validarMontos = () => (process.env.PUNTO_VALIDAR_MONTOS ?? '').trim().toLowerCase() !== 'false'
const puntoActivo = () => (process.env.PUNTO_ACTIVO ?? '').trim().toLowerCase() !== 'false'

export default async function handler(req: Request, context?: { ip?: string }): Promise<Response> {
  if (req.method !== 'POST' && req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } })
  if (!origenPermitido(req)) return json({ error: 'origen' }, 403)
  // El widget pregunta el estado al abrir el panel, para mostrar solo "Hablar con el equipo" si Punto está apagado.
  if (req.method === 'GET') return json({ activo: puntoActivo() }, 200)
  if (!puntoActivo()) return json({ error: 'desactivado' }, 503)
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return json({ error: 'demasiado_largo' }, 413)

  let cuerpo: { mensajes?: unknown; ofrecido?: unknown }
  try {
    cuerpo = await req.json()
  } catch {
    return json({ error: 'json_invalido' }, 400)
  }
  const historial = limpiarHistorial(cuerpo?.mensajes)
  if (!historial.length || historial[historial.length - 1].role !== 'user') return json({ error: 'sin_mensaje' }, 400)

  const ip = context?.ip ?? req.headers.get('x-nf-client-connection-ip') ?? 'desconocida'
  const limite = await revisarLimites(ip)
  if (limite === 'intervalo') return Response.json({ error: limite }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '3' } })
  if (limite !== 'ok') return json({ error: limite }, 429) // 'limite' (tope de esa IP) o 'tope' (tope global del día)

  const precios = await obtenerPrecios()
  const validos = montosVigentes(precios)
  // El cliente deja la etiqueta en las respuestas que mostraron el botón: así se sabe si el pase ya se ofreció. Al modelo no le llega.
  const politica = politicaDeOferta(historial, cuerpo?.ofrecido === true)
  const yaOfrecio = !politica.ofrecer && politica.motivo === 'ya_ofrecido'
  const charla = historial.map((m) => (m.role === 'assistant' ? { ...m, content: m.content.replaceAll(ETIQUETA_OFRECIDA, '').trim() } : m))
  const sistema = SYSTEM_PROMPT.replace('{{conocimiento}}', armarConocimiento(precios)) + (yaOfrecio ? AVISO_YA_OFRECIDO : '')
  const mensajes = [{ role: 'system', content: sistema }, ...charla]

  for (const p of proveedores()) {
    const r = await intentar(p, mensajes, req.signal)
    if (!r) continue
    console.log(`[punto] respondió ${p.nombre}`)

    const enc = new TextEncoder()
    const evento = (o: unknown) => enc.encode(`data: ${JSON.stringify(o)}\n\n`)
    const stream = new ReadableStream<Uint8Array>({
      async start(ctrl) {
        try {
          const crudo = (async function* () {
            yield r.primero
            yield* r.resto
          })()
          // Defensa de precios: ningún monto fuera de la lista vigente llega al chat (ver punto/montos.ts).
          // PUNTO_VALIDAR_MONTOS=false la apaga solo para medir la latencia; en producción queda siempre activa.
          const validada = validarMontos() ? validarPorFrase(crudo, validos) : (async function* () { for await (const d of crudo) yield { delta: d } })()
          // Si en este turno no corresponde ofrecer WhatsApp, salen la etiqueta y la pregunta de cierre (ver punto/oferta.ts).
          const fuente = aplicarPolitica(validada, politica)
          for await (const ev of fuente) {
            ctrl.enqueue(evento(ev))
            if ('reemplazar' in ev) {
              console.warn('[punto] respuesta con un monto fuera de la lista: reemplazada') // sin el contenido ni la IP
              void r.resto.return(undefined)
              break
            }
          }
        } catch {
          ctrl.enqueue(evento({ error: 'stream' })) // cortado a mitad: el cliente decide qué mostrar
        }
        ctrl.enqueue(enc.encode('data: [DONE]\n\n'))
        ctrl.close()
      },
      cancel() {
        void r.resto.return(undefined)
      },
    })
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        // Qué proveedor respondió: solo en desarrollo (netlify dev), no se expone en producción.
        ...(process.env.NETLIFY_DEV === 'true' ? { 'X-Punto-Proveedor': p.nombre } : {}),
      },
    })
  }
  return json({ error: 'sin_servicio' }, 503)
}
