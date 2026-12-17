import ServicePage from './ServicePage'
import { SERVICIOS } from '../../data/servicios'

export default function AutomatizacionProcesos() {
  const servicio = SERVICIOS.find((s) => s.id === 'automatizacion-de-procesos')
  if (!servicio) return null
  return <ServicePage servicio={servicio} />
}
