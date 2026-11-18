import type { SheetConfig } from '../hooks/useSheetConfig'

// Claves de la config (Sheet) con el rango de precio de cada plan de mantenimiento mensual.
export const MANT_MAP: Record<string, { min: keyof SheetConfig; max: keyof SheetConfig }> = {
  basico:   { min: 'price_mant_basico_min',   max: 'price_mant_basico_max' },
  estandar: { min: 'price_mant_estandar_min', max: 'price_mant_estandar_max' },
  pro:      { min: 'price_mant_pro_min',      max: 'price_mant_pro_max' },
}

// Clave de la config con el "desde" público de cada servicio (un solo valor, sin rango).
export const PRICE_MAP: Record<string, keyof SheetConfig> = {
  'presencia-web-esencial':    'price_esencial_min',
  'landing-page-profesional':  'price_landing_min',
  'sitio-web-corporativo':     'price_corporativo_min',
  'sistema-a-medida':          'price_sistema_min',
  'automatizacion-whatsapp':   'price_bot_min',
  'automatizacion-de-procesos': 'price_procesos_min',
}

// Precio "desde" del plan mensual de hosting y cambios que algunos servicios muestran en su página (Servicio.plan).
export const PLAN_MAP: Record<string, keyof SheetConfig> = {
  'presencia-web-esencial': 'price_presencia_plan_min',
}

// Valor de la hora adicional de cambios del mantenimiento mensual.
export const HORA_EXTRA_KEY: keyof SheetConfig = 'price_hora_extra'
