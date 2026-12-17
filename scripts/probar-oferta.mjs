// Pruebas del control de "cuándo se puede ofrecer WhatsApp". Sin red ni servidor.
// Uso: node --test scripts/probar-oferta.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { politicaDeOferta, aplicarPolitica, sinInvitaciones, describio } = await import(pathToFileURL(path.join(raiz, 'netlify/functions/punto/oferta.ts')).href)

const u = (content) => ({ role: 'user', content })
const a = (content) => ({ role: 'assistant', content })
const conBoton = a('Está entre $900.000 y $1.300.000. ¿Querés que lo charlemos con el equipo por WhatsApp?\n[WHATSAPP]')
const despues = (q) => politicaDeOferta([u('turnera para mi gimnasio'), conBoton, u(q)]).modo

async function correr(historial, ...trozos) {
  let texto = ''
  const fuente = (async function* () {
    for (const delta of trozos) yield { delta }
  })()
  for await (const e of aplicarPolitica(fuente, politicaDeOferta(historial))) texto = 'reemplazar' in e ? e.reemplazar : texto + e.delta
  return texto
}

test('ya se ofreció: no se vuelve a ofrecer (#29)', () => {
  for (const q of ['Sí, quiero que paguen con MercadoPago al reservar y que les llegue un recordatorio por WhatsApp.', '¿Y una básica, sin aviso por WhatsApp, solo turnos web?', '¿El hosting está incluido?', '¿Hacen bots de WhatsApp?'])
    assert.equal(despues(q), 'ya_ofrecido', q)
})

test('la persona lo pide o dice que sí a la oferta: se ofrece', () => {
  for (const q of ['Me sirve. Quiero un presupuesto.', 'Quiero hablar con el equipo', '¿Me pasan el WhatsApp?', 'sí', 'Dale, por favor']) assert.equal(despues(q), 'pedido', q)
})

test('mencionar un presupuesto no es pedirlo', () => {
  for (const q of ['Tengo poco presupuesto para una web', '¿El presupuesto tiene validez?', 'Me pasaron otra cotización más barata']) assert.equal(politicaDeOferta([u(q)]).modo, 'si_describio', q)
})

test('un "sí" a una pregunta que no era la oferta no reabre el botón', () => {
  assert.equal(politicaDeOferta([u('turnera'), conBoton, u('¿y más simple?'), a('Esa es la esencial. ¿Te sirve?'), u('sí')]).modo, 'ya_ofrecido')
})

test('si la oferta salió de la ventana de historial, vale el aviso del cliente', () => {
  assert.equal(politicaDeOferta([u('¿y con reportes?')], true).modo, 'ya_ofrecido')
})

test('describió: hacen falta rubro y alcance, y el rubro tiene que haberlo dicho la persona', () => {
  assert.ok(describio('Rubro: gimnasio. Alcance: turnera completa.', 'reservas para mi gimnasio'))
  assert.ok(describio('Rubro: clínica. Alcance: sistema a medida.', 'Es una clinica con 3 sedes'))
  assert.ok(!describio('Alcance: landing page.', 'precio de una landing'), 'sin rubro')
  assert.ok(!describio('Rubro: gimnasio.', 'mi gimnasio'), 'sin alcance')
  assert.ok(!describio('Rubro: peluquería. Alcance: web.', '¿Cuánto sale una landing?'), 'rubro inventado')
  assert.ok(!describio('Rubro: web esencial. Alcance: mantenimiento.', '¿Tienen mantenimiento para la web esencial?'), 'un servicio no es un rubro')
  assert.ok(!describio('', 'hola'))
})

test('consultas sueltas: sin botón ni pregunta, aunque el modelo los ponga (#6, #17, #20, anticipo, plazos)', async () => {
  for (const q of ['¿Cuánto sale el mantenimiento mensual?', '¿Tienen mantenimiento para la web esencial?', '¿Cuánto cuesta una hora adicional de cambios en el mantenimiento?', '¿Piden anticipo? ¿Cuánto?', '¿Cuánto tarda una landing page?', '¿El hosting está incluido en el precio?'])
    for (const tag of ['[WHATSAPP]', '[WHATSAPP: Interés: Plan Presencia.]', '[WHATSAPP: Rubro: web esencial. Alcance: mantenimiento.]']) {
      const t = await correr([u(q)], 'Esta es la respuesta. ', '¿Querés seguir por WhatsApp?\n', tag)
      assert.equal(t.trim(), 'Esta es la respuesta.', `${q} ${tag}`)
    }
})

test('con rubro y alcance descriptos: salen la pregunta y la etiqueta con su resumen', async () => {
  const crudo = 'Te va la turnera completa. ¿Querés que lo charlemos con el equipo por WhatsApp?\n[WHATSAPP: Rubro: gimnasio. Alcance: turnera completa, 1 sede.]'
  for (let i = 1; i < crudo.length; i++) {
    const t = await correr([u('turnos para mi gimnasio, una sede')], crudo.slice(0, i), crudo.slice(i))
    assert.match(t, /^Te va la turnera completa\. ¿Querés que lo charlemos con el equipo por WhatsApp\?\s+\[WHATSAPP: Rubro: gimnasio\. Alcance: turnera completa, 1 sede\.\]$/, `corte ${i}`)
  }
})

test('invitación sin etiqueta y sin descripción: se saca', async () => {
  assert.equal((await correr([u('¿cuánto sale?')], 'Arranca desde $80.000. ¿Querés charlar los detalles con el equipo?')).trim(), 'Arranca desde $80.000.')
})

test('si lo pide y el modelo se olvida de la etiqueta, el botón sale igual', async () => {
  assert.match(await correr([u('Quiero hablar con el equipo')], 'Dale.'), /\[WHATSAPP\]$/)
})

test('ya ofrecido: ni una etiqueta con rubro y alcance lo reabre', async () => {
  const t = await correr([u('turnera para mi gimnasio'), conBoton, u('¿y con pagos?')], 'Entra en la completa. ¿Querés seguir por WhatsApp?\n[WHATSAPP: Rubro: gimnasio. Alcance: completa.]')
  assert.equal(t.trim(), 'Entra en la completa.')
})

test('si la respuesta era solo la invitación, queda un texto sin botón', async () => {
  assert.match(await correr([u('¿cobran por hora?')], '¿Querés seguir por WhatsApp?\n[WHATSAPP]'), /Eso lo define el equipo\. Si me contás/)
  assert.match(await correr([u('turnera'), conBoton, u('¿y cobran por hora?')], '¿Querés seguir por WhatsApp?\n[WHATSAPP]'), /botón de WhatsApp que te dejé más arriba/)
})

test('la respuesta de seguridad de montos sale sin botón si no corresponde', async () => {
  const fuente = (async function* () {
    yield { reemplazar: 'Eso lo define el equipo. ¿Querés seguir por WhatsApp?\n[WHATSAPP]' }
  })()
  const ev = []
  for await (const e of aplicarPolitica(fuente, politicaDeOferta([u('¿cuánto sale?')]))) ev.push(e)
  assert.deepEqual(ev, [{ reemplazar: 'Eso lo define el equipo.' }])
})

test('saludo, respuestas fijas, preguntas de calificación y "Eso lo define el equipo." no se tocan', () => {
  for (const t of ['¡Hola! Soy Punto, el asistente de SCdev. ¿En qué te ayudo?', 'Si querés, contame acá de qué se trata.', '¿Querés recordatorios por WhatsApp o por mail?', '¿Querés cobrar seña o pago online al reservar?', '¿De qué rubro es tu negocio?', '¿Te sirve?', 'Eso lo define el equipo.', 'Eso lo consulta el equipo.', 'El valor final lo confirma el equipo con una propuesta.'])
    assert.equal(sinInvitaciones(t), t)
})
