import { SERVICIOS } from '../../../src/data/servicios.ts'
import { PRICE_MAP, PLAN_MAP, TURNERA_MAP, HORA_EXTRA_KEY } from '../../../src/data/precios.ts'
import { CONDICION_PAGO } from '../../../src/data/condiciones.ts'
import { PLANES, BENEFICIOS, fraseBeneficio, notasMantenimiento } from '../../../src/data/mantenimiento.ts'

// Base de conocimiento de Punto: solo información pública y confirmada. Los precios NO se escriben acá:
// salen de la config en vivo (config.ts) y los textos y plazos, de src/data/servicios.ts.
// Los hechos sin confirmar o no públicos (hosting incluido, validez del presupuesto, Diagnóstico digital) tampoco van.
// El repo es público: no escribir acá nada que no pueda leer cualquiera. El hosting solo se menciona como parte del Plan Presencia (servicios.ts): ver "Punto (Parte A)" en docs/pendientes.md.

const pesos = (v: string) => '$' + Number(v).toLocaleString('es-AR')

// Precio mínimo de cada plan de mantenimiento (clave del Sheet), en el orden de PLANES.
const CLAVE_PLAN: Record<string, string> = {
  basico: 'price_mant_basico_min',
  estandar: 'price_mant_estandar_min',
  pro: 'price_mant_pro_min',
}

/** Un plan por línea, con su precio en vivo y exactamente los beneficios de src/data/mantenimiento.ts. */
function planesDeMantenimiento(precios: Record<string, string>): string {
  return PLANES.map((p, i) => {
    const incluye = BENEFICIOS.filter((b) => b.valores[i]).map((b) => (typeof b.valores[i] === 'string' ? fraseBeneficio(b, b.valores[i] as string) : b.texto))
    const noIncluye = BENEFICIOS.filter((b) => !b.valores[i]).map((b) => b.texto)
    return `  - ${p.nombre} (${p.para}): desde ${pesos(precios[CLAVE_PLAN[p.id]])}/mes. Incluye: ${incluye.join(', ')}.${noIncluye.length ? ` No incluye: ${noIncluye.join(', ')}.` : ''}`
  }).join('\n')
}

/** Los dos niveles de turnera, con su rango en vivo. Lo que excede la completa es Sistema / Plataforma a Medida. */
function turneras(precios: Record<string, string>): string {
  const rango = (k: keyof typeof TURNERA_MAP) => `${pesos(precios[TURNERA_MAP[k].min])} a ${pesos(precios[TURNERA_MAP[k].max])}`
  return `Turneras y sistemas de reservas (se dan en rango, no con "desde"; el plazo es estimado)
- Turnera esencial: ${rango('esencial')}, 3 a 4 semanas. 1 profesional, 1 sede, 1 servicio. Incluye reserva online con cupos, panel para gestionar la agenda y confirmación por mail. No incluye pagos online, recordatorios por WhatsApp ni control automático de membresías.
- Turnera completa: ${rango('completa')}, 4 a 6 semanas. Todo lo de la esencial más alguno de estos: control de cupos según membresía o plan, pago online con MercadoPago, recordatorios por WhatsApp o mail, varios servicios.
- Varios profesionales o sedes, lógica de negocio compleja, roles, integraciones o facturación: ya es un Sistema / Plataforma a Medida, con su "desde" y su plazo.
- El precio de una turnera depende de: cantidad de profesionales o sedes, servicios con distinta duración, membresías, pago o seña online, recordatorios, reportes, cancelación y reprogramación, e integraciones.`
}

/** Regla explícita: sin esto, algunos modelos contestan "mantenimiento para la web esencial" con Básico, Estándar y Pro. */
function reglaPlanes(precios: Record<string, string>): string {
  return SERVICIOS.flatMap((s) => {
    const clave = PLAN_MAP[s.id]
    if (!s.plan || !clave) return []
    return [`- REGLA: si preguntan por mantenimiento, hosting o cambios para ${s.nombre} (también "la web esencial" o "la esencial web"), nombrá SIEMPRE el ${s.plan.nombre}: ${pesos(precios[clave])} por mes. Incluye: ${s.plan.incluye.join(', ')}. ${s.plan.alcance} No contestes esa pregunta con Básico, Estándar o Pro.`]
  }).join('\n')
}

export function armarConocimiento(precios: Record<string, string>): string {
  const servicios = SERVICIOS.map((s) => {
    const clave = PRICE_MAP[s.id]
    const desde = clave ? pesos(precios[clave]) : s.precio
    // El servicio de entrada se marca para el "punto de partida".
    const plazo = s.tiempo
    const entrada = s.badge?.tipo === 'entrada' ? ' (servicio de entrada, el punto de partida)' : ''
    const clavePlan = PLAN_MAP[s.id]
    const plan = s.plan && clavePlan
      ? `
  - ${s.plan.nombre}: ${pesos(precios[clavePlan])} por mes. ${s.plan.alcance} Incluye: ${s.plan.incluye.join(', ')}.`
      : ''
    return `- ${s.nombre}${entrada}: desde ${desde}, ${plazo}. ${s.descripcion}${plan}`
  }).join('\n')

  return `Sobre SCdev
- Equipo de desarrollo web de La Plata y Ensenada. Trabaja con PyMEs, comercios y profesionales.
- Precios fijos en pesos, no en dólares.
- Forma de pago de los proyectos: ${CONDICION_PAGO} (el 50% inicial es el anticipo). Medios de pago, cuotas y cualquier otra condición los define el equipo.
- Si el hosting está incluido en el precio de un proyecto lo confirma el equipo: si preguntan, derivá a WhatsApp. El hosting del Plan Presencia sí lo podés explicar.
- Logos: no los hace SCdev directamente, pero se puede coordinar con un diseñador y se cotiza aparte.
- Redes sociales: SCdev no las gestiona. Se derivan a Balance Agency, que trabaja redes.

Servicios y precios de referencia (desde)
${servicios}
- Mantenimiento mensual (los beneficios de cada plan son exactamente estos; no agregues otros):
${planesDeMantenimiento(precios)}
- ${notasMantenimiento(pesos(precios[HORA_EXTRA_KEY])).join(' ')}
${reglaPlanes(precios)}

${turneras(precios)}

Son precios de referencia; el valor final depende de lo que necesite cada negocio.`
}
