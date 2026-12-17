// Pruebas del control de "cuándo se puede ofrecer WhatsApp". Sin red ni servidor.
// Uso: node --test scripts/probar-oferta.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { politicaDeOferta, aplicarPolitica, sinInvitaciones } = await import(pathToFileURL(path.join(raiz, 'netlify/functions/punto/oferta.ts')).href)

const u = (content) => ({ role: 'user', content })
const a = (content) => ({ role: 'assistant', content })
const conBoton = a('Está entre $900.000 y $1.300.000. ¿Querés que lo charlemos con el equipo por WhatsApp?\n[WHATSAPP]')
const despues = (q) => politicaDeOferta([u('turnera para mi gimnasio'), conBoton, u(q)])

test('ya se ofreció: no se vuelve a ofrecer (#29)', () => {
  for (const q of ['Sí, quiero que paguen con MercadoPago al reservar y que les llegue un recordatorio por WhatsApp.', '¿Y una básica, sin aviso por WhatsApp, solo turnos web?', '¿El hosting está incluido?', '¿Hacen bots de WhatsApp?'])
    assert.deepEqual(despues(q), { ofrecer: false, motivo: 'ya_ofrecido' }, q)
})

test('ya se ofreció, pero la persona lo pide o dice que sí: se ofrece', () => {
  for (const q of ['Me sirve. Quiero un presupuesto.', 'Quiero hablar con el equipo', '¿Me pasan el WhatsApp?', 'sí', 'Dale, por favor']) assert.deepEqual(despues(q), { ofrecer: true }, q)
})

test('un "sí" a una pregunta que no era la oferta no reabre el botón', () => {
  assert.deepEqual(politicaDeOferta([u('turnera'), conBoton, u('¿y más simple?'), a('Esa es la esencial. ¿Te sirve?'), u('sí')]), { ofrecer: false, motivo: 'ya_ofrecido' })
})

test('cuenta como ofrecido la pregunta sin botón, y el aviso del cliente cuando la oferta salió de la ventana', () => {
  assert.equal(politicaDeOferta([u('un número'), a('Entre $600.000 y $800.000. ¿Te gustaría que el equipo te envíe una propuesta con más detalle?'), u('es para yoga')]).ofrecer, false)
  assert.equal(politicaDeOferta([u('¿y con reportes?')], true).ofrecer, false)
})

test('precio de catálogo suelto: sin oferta (#6, #20)', () => {
  for (const q of ['¿Cuánto sale el mantenimiento mensual?', '¿Cuánto cuesta una hora adicional de cambios en el mantenimiento?', '¿Cuánto sale una landing page?'])
    assert.deepEqual(politicaDeOferta([u(q)]), { ofrecer: false, motivo: 'precio_suelto' }, q)
})

test('plazos y anticipo, que Punto contesta solo: sin oferta (#8, #16)', () => {
  for (const q of ['¿En cuánto tiempo me entregan una presencia web esencial y un sitio corporativo?', '¿Cuánto tarda una landing page?', '¿Piden anticipo? ¿Cuánto?'])
    assert.deepEqual(politicaDeOferta([u(q)]), { ofrecer: false, motivo: 'precio_suelto' }, q)
})

test('lo que solo confirma el equipo, o un pedido de presupuesto, conserva el botón', () => {
  for (const q of ['¿Cuánto cobran por hora?', '¿El hosting está incluido en el precio?', '¿Cuánto sale la landing con descuento?', '¿Cuánto sale? Quiero un presupuesto de una landing', 'Necesito una turnera para mi barbería']) assert.deepEqual(politicaDeOferta([u(q)]), { ofrecer: true }, q)
})

test('saludo y respuestas fijas del widget no cuentan como oferta', () => {
  for (const t of ['¡Hola! Soy Punto, el asistente de SCdev. ¿En qué te ayudo?', 'El valor final depende de lo que necesite tu negocio. Eso lo confirma el equipo.', 'Si querés, contame acá de qué se trata.'])
    assert.equal(sinInvitaciones(t), t)
})

test('las preguntas de calificación y "Eso lo define el equipo." no se tocan', () => {
  for (const t of ['¿Querés recordatorios por WhatsApp o por mail?', '¿Querés cobrar seña o pago online al reservar?', '¿De qué rubro es tu negocio?', '¿Qué nivel te interesa para tu sitio?', '¿Te sirve?', 'Eso lo define el equipo.', 'Eso lo consulta el equipo.', 'El valor final lo confirma el equipo con una propuesta.'])
    assert.equal(sinInvitaciones(t), t)
})

test('las invitaciones que se vieron en la batería se sacan', () => {
  for (const t of ['¿Querés seguir por WhatsApp?', '¿Querés que el equipo te envíe la propuesta por WhatsApp?', '¿Querés que lo charlemos con el equipo por WhatsApp?', '¿Querés que te pase con el equipo para afinar el presupuesto?', '¿Te gustaría que el equipo te envíe una propuesta con más detalle?', 'Te paso con el equipo para que te hagan un presupuesto personalizado.'])
    assert.equal(sinInvitaciones(t).trim(), '', t)
})

async function correr(politica, eventos) {
  let texto = ''
  const fuente = (async function* () {
    for (const e of eventos) yield e
  })()
  for await (const e of aplicarPolitica(fuente, politica)) texto = 'reemplazar' in e ? e.reemplazar : texto + e.delta
  return texto
}
const no = { ofrecer: false, motivo: 'ya_ofrecido' }
const d = (...t) => t.map((delta) => ({ delta }))

test('stream: saca pregunta y etiqueta con resumen, partida en cualquier punto', async () => {
  const crudo = 'Eso entra en la completa, con pago online. ¿Querés seguir por WhatsApp?\n[WHATSAPP: Rubro: gimnasio. Alcance: completa.]'
  for (let i = 1; i < crudo.length; i++) assert.equal((await correr(no, d(crudo.slice(0, i), crudo.slice(i)))).trim(), 'Eso entra en la completa, con pago online.', `corte ${i}`)
})

test('stream: si la respuesta era solo la invitación, queda un texto sin botón', async () => {
  const t = await correr(no, d('¿Querés seguir por WhatsApp?\n[WHATSAPP]'))
  assert.match(t, /botón de WhatsApp que te dejé más arriba/)
  assert.ok(!t.includes('[WHATSAPP'))
})

test('stream: la respuesta de seguridad de montos también sale sin botón', async () => {
  assert.equal(await correr(no, [{ delta: 'Hola. ' }, { reemplazar: 'Eso lo define el equipo. ¿Querés seguir por WhatsApp?\n[WHATSAPP]' }]), 'Eso lo define el equipo.')
})

test('stream: cuando se puede ofrecer, no cambia nada', async () => {
  assert.equal(await correr({ ofrecer: true }, d('Dale. ¿Querés seguir por WhatsApp?\n[WHATSAPP]')), 'Dale. ¿Querés seguir por WhatsApp?\n[WHATSAPP]')
})
