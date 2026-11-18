export const PLANES: { id: string; nombre: string; para: string; destacado?: boolean }[] = [
  { id: 'basico', nombre: 'Básico', para: 'Sitios simples' },
  { id: 'estandar', nombre: 'Estándar', para: 'Negocios con sitio activo', destacado: true },
  { id: 'pro', nombre: 'Pro', para: 'Negocios que lo usan todos los días' },
]

// true = incluido, false = no incluido, string = valor puntual. Un valor por plan, en el orden de PLANES.
// `frase` es la forma en que se lee un valor puntual en una lista (vista de celular y Punto); `{v}` es el valor.
export const BENEFICIOS: { texto: string; valores: (boolean | string)[]; frase?: string }[] = [
  { texto: 'Hosting y SSL', valores: [true, true, true] },
  { texto: 'Actualizaciones de seguridad', valores: [true, true, true] },
  { texto: 'Soporte por WhatsApp', valores: [true, true, true] },
  { texto: 'Horas de cambios por mes', valores: ['1 hora', '2 horas', '6 horas'], frase: '{v} de cambios por mes' },
  { texto: 'Reporte mensual de analytics', valores: [false, true, true] },
  { texto: 'Backup semanal', valores: [false, true, true] },
  { texto: 'Prioridad en soporte', valores: [false, false, true] },
  { texto: 'Auditoría SEO trimestral', valores: [false, false, true] },
]

/** Un beneficio con valor puntual como frase: "2 horas de cambios por mes". Sale de los mismos datos de arriba. */
export function fraseBeneficio(b: { texto: string; frase?: string }, valor: string): string {
  return b.frase ? b.frase.replace('{v}', valor) : `${b.texto}: ${valor}`
}

/** Notas al pie del mantenimiento. `horaExtra` ya viene formateado ("$25.000"), de la config. */
export function notasMantenimiento(horaExtra: string): string[] {
  return [
    `Las horas incluidas no se acumulan de un mes al otro. Las horas adicionales se cotizan a ${horaExtra} y se avisan antes de hacerlas.`,
    'En sistemas a medida, la infraestructura se informa como un ítem aparte.',
  ]
}
