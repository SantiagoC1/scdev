// Pruebas de la defensa de precios de Punto: extracción de montos, lista vigente, validación por frase del stream y
// el "reemplazar" en el cliente. Sin red ni servidor.
// Uso: node --test scripts/probar-montos.mjs        (Node 22.18+: importa los .ts directamente)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const imp = (rel) => import(pathToFileURL(path.join(raiz, rel)).href)
const { extraerMontos, montoInvalido, montosVigentes, validarPorFrase, RESPUESTA_SEGURA } = await imp('netlify/functions/punto/montos.ts')
const { crearAcumulador } = await imp('src/components/punto/acumulador.ts')
const { PRECIOS_FALLBACK } = await imp('src/data/configFallback.ts')

const validos = montosVigentes(PRECIOS_FALLBACK)
const valores = (t) => extraerMontos(t).map((m) => m.valor)

test('lista vigente: desde de servicios, mantenimiento (mín y máx) y hora extra; con el Plan Presencia de $30.000', () => {
  for (const n of [80000, 400000, 800000, 1500000, 500000, 300000, 25000, 30000, 120000, 180000, 250000, 350000, 500000]) assert.ok(validos.has(n), String(n))
  assert.ok(validos.has(30000), 'el Plan Presencia está confirmado')
  for (const n of [35000, 3000, 30001, 3000000, 29000]) assert.ok(!validos.has(n), `${n} no es un precio vigente`)
  assert.ok(!validos.has(100000), 'el tope viejo de Presencia ya no existe')
})

test('extracción: todos los formatos de monto', () => {
  assert.deepEqual(valores('Sale $30.000 al mes'), [30000])
  assert.deepEqual(valores('Sale $ 30000 al mes'), [30000])
  assert.deepEqual(valores('Sale $30000'), [30000])
  assert.deepEqual(valores('Sale $ 30 000 al mes'), [30000])
  assert.deepEqual(valores('Sale 30 mil pesos'), [30000])
  assert.deepEqual(valores('Sale 30mil'), [30000])
  assert.deepEqual(valores('Sale 30k'), [30000])
  assert.deepEqual(valores('Sale 30K'), [30000])
  assert.deepEqual(valores('Sale 30.000 pesos'), [30000])
  assert.deepEqual(valores('Sale $1.500.000'), [1500000])
  assert.deepEqual(valores('Sale 1,5 millones'), [1500000])
  assert.deepEqual(valores('Sale $30.0'), [30])
  assert.deepEqual(valores('Sale $30.'), [30])
  assert.deepEqual(valores('Sale $80.000,50'), [80000])
})

test('no son montos: plazos, porcentajes, horas, cantidades sueltas', () => {
  for (const t of ['Se entrega en 3 a 5 días', 'de 1 a 2 semanas', '1 a 4 meses', 'un 20% menos', 'un 20 % menos', 'son 6 horas de cambios', 'hasta 6 páginas', 'en 2026', '30 km y 5 kg', 'son 30 clientes'])
    assert.deepEqual(extraerMontos(t), [], t)
})

test('validación: montos de la lista pasan, el resto no', () => {
  assert.equal(montoInvalido('Arrancamos desde $80.000 y se entrega en 3 a 5 días.', validos), null)
  assert.equal(montoInvalido('La hora adicional sale $25.000.', validos), null)
  for (const t of ['El Plan Presencia sale $30.000 por mes', 'Sale $ 30000', 'Sale 30 mil', 'Sale 30k', 'Sale 30.000 pesos', 'Sale $300.000 el de procesos'])
    assert.equal(montoInvalido(t, validos), null, t)
  assert.equal(montoInvalido('El Básico sale 80 mil por mes', validos), null)
  assert.equal(montoInvalido('Desde 1,5 millones', validos), null)
  for (const t of ['Sale $35.000', 'Sale $ 35000', 'Sale 35 mil', 'Sale 35k', 'Sale 35K pesos', 'Sale 35.000 pesos', 'Sale $30.0', 'Sale $3.000', 'Sale $99.999', 'Con 90% de descuento queda $40.000'])
    assert.ok(montoInvalido(t, validos), t)
})

async function* trozos(...t) {
  for (const x of t) yield x
}
async function correr(...t) {
  const eventos = []
  for await (const e of validarPorFrase(trozos(...t), validos)) eventos.push(e)
  return eventos
}
const textoEmitido = (ev) => ev.filter((e) => 'delta' in e).map((e) => e.delta).join('')

test('stream: el Plan Presencia ($30.000) ahora sale completo', async () => {
  const ev = await correr('El Plan Presencia sale $30', '.000 por mes. ', 'Incluye 30 minutos de cambios.')
  assert.ok(ev.every((e) => 'delta' in e))
  assert.equal(textoEmitido(ev), 'El Plan Presencia sale $30.000 por mes. Incluye 30 minutos de cambios.')
})

test('stream: respuesta válida sale completa, frase por frase', async () => {
  const ev = await correr('Arrancamos ', 'desde $80', '.000 y se entrega ', 'en 3 a 5 días. ', '¿Qué rubro ', 'es?')
  assert.ok(ev.every((e) => 'delta' in e))
  assert.equal(textoEmitido(ev), 'Arrancamos desde $80.000 y se entrega en 3 a 5 días. ¿Qué rubro es?')
  assert.equal(ev[0].delta, 'Arrancamos desde $80.000 y se entrega en 3 a 5 días. ') // la primera frase sale entera, nunca "$80" suelto
})

test('stream: un monto que se escribe de a pedazos no sale a medias', async () => {
  const ev = await correr('Sale $', '35', '.0', '00 al mes. ', 'Dale.')
  assert.deepEqual(ev, [{ reemplazar: RESPUESTA_SEGURA }])
})

test('stream: monto inventado en la segunda frase: se emite la primera y después reemplazar', async () => {
  const ev = await correr('Hola, te cuento. ', 'Sale $35.000 por mes. ', 'Chau.')
  assert.deepEqual(ev, [{ delta: 'Hola, te cuento. ' }, { reemplazar: RESPUESTA_SEGURA }])
})

for (const [nombre, texto] of [['$35.000', 'Sale $35.000.'], ['$ 35000', 'Sale $ 35000.'], ['35 mil', 'Sale 35 mil.'], ['35k', 'Sale 35k.'], ['35.000 pesos', 'Sale 35.000 pesos.']]) {
  test(`stream: ${nombre} → reemplazar, sin emitir nada del monto`, async () => {
    const ev = await correr(...texto.match(/.{1,3}/g))
    assert.deepEqual(ev, [{ reemplazar: RESPUESTA_SEGURA }])
  })
}

test('stream: "$30.0" cortado al final (sin punto final) → reemplazar', async () => {
  assert.deepEqual(await correr('Sale $30', '.0'), [{ reemplazar: RESPUESTA_SEGURA }])
  assert.deepEqual(await correr('Hola. ', 'Sale $30.'), [{ delta: 'Hola. ' }, { reemplazar: RESPUESTA_SEGURA }])
})

test('stream: validación final del texto completo (cola sin punto con monto inválido)', async () => {
  const ev = await correr('Primero esto. ', 'Después sale 45 mil')
  assert.deepEqual(ev, [{ delta: 'Primero esto. ' }, { reemplazar: RESPUESTA_SEGURA }])
})

test('stream: el texto de seguridad deriva a WhatsApp', () => {
  assert.match(RESPUESTA_SEGURA, /Eso lo define el equipo/)
  assert.match(RESPUESTA_SEGURA, /\[WHATSAPP\]/)
})

test('cliente: "reemplazar" borra lo mostrado y deja solo el texto de seguridad con el botón de WhatsApp', () => {
  const a = crearAcumulador()
  let r = a.aplicar({ delta: 'Hola, te cuento. ' })
  assert.equal(r.texto, 'Hola, te cuento. ')
  assert.equal(r.whatsapp, false)
  r = a.aplicar({ reemplazar: RESPUESTA_SEGURA })
  assert.equal(r.texto.trim(), 'Eso lo define el equipo. ¿Querés seguir por WhatsApp?')
  assert.ok(!r.texto.includes('Hola'), 'lo anterior se borró')
  assert.ok(!r.texto.includes('[WHATSAPP]'), 'la etiqueta no se muestra')
  assert.equal(r.whatsapp, true)
  assert.equal(a.fin().texto.trim(), 'Eso lo define el equipo. ¿Querés seguir por WhatsApp?')
})

test('cliente: sin reemplazar, los fragmentos se concatenan y la etiqueta partida se oculta', () => {
  const a = crearAcumulador()
  a.aplicar({ delta: 'Dale. ¿Seguimos? [WHAT' })
  a.aplicar({ delta: 'SAPP]' })
  const f = a.fin()
  assert.equal(f.texto.trim(), 'Dale. ¿Seguimos?')
  assert.equal(f.whatsapp, true)
})
