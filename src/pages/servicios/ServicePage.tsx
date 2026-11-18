import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Palette, Smartphone, MessageCircle, FileText, Rocket, Zap,
  Sparkles, BarChart2, Search, TrendingUp, Database, Settings,
  Monitor, BookOpen, ClipboardList, File, RefreshCw, Mail, GraduationCap,
  Globe, Building2, Bot,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import Navbar from '../../components/layout/Navbar'
import Footer from '../../components/layout/Footer'
import type { Servicio } from '../../data/servicios'
import { useConfig } from '../../context/ConfigContext'
import { formatPrice, buildWALink } from '../../hooks/useSheetConfig'
import { useModal } from '../../context/ModalContext'
import PageMeta from '../../components/ui/PageMeta'
import { PRICE_MAP, PLAN_MAP } from '../../data/precios'
import { SITE_URL } from '../../constants'
import { track } from '../../utils/track'
const INCLUDE_ICON_MAP: Record<string, LucideIcon> = {
  Palette, Smartphone, MessageCircle, FileText, Rocket, Zap,
  Sparkles, BarChart2, Search, TrendingUp, Database, Settings,
  Monitor, BookOpen, ClipboardList, File, RefreshCw, Mail, GraduationCap,
  Globe, Building2, Bot,
}

interface Props {
  servicio: Servicio
}

export default function ServicePage({ servicio }: Props) {
  const config = useConfig()
  const { openContact } = useModal()
  const clave = PRICE_MAP[servicio.id]
  const precio = `Desde ${clave ? formatPrice(config[clave]) : servicio.precio}`
  const clavePlan = PLAN_MAP[servicio.id]
  const precioPlan = servicio.plan && clavePlan ? formatPrice(config[clavePlan]) : null
  const textoPlan = servicio.plan && precioPlan ? servicio.plan.resumen.replace('{precio}', precioPlan) : null
  const waLink = buildWALink(config.whatsapp_number, servicio.waText)

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  const url = `${SITE_URL}${servicio.slug}`
  const minimo = clave ? config[clave].replace(/\D/g, '') : ''
  const sinPlazo = !/\d/.test(servicio.tiempo) || servicio.descripcion.includes(servicio.tiempo)
  const descripcion = `${servicio.nombre} en La Plata y toda Argentina. ${servicio.descripcion.replace(/\.$/, '')}.${sinPlazo ? '' : ` Entrega en ${servicio.tiempo}.`}`
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        '@id': `${url}#servicio`,
        name: servicio.nombre,
        serviceType: servicio.nombre,
        description: descripcion,
        url,
        provider: { '@id': `${SITE_URL}/#business` },
        areaServed: { '@type': 'Country', name: 'Argentina' },
        ...(minimo && {
          offers: {
            '@type': 'Offer',
            priceCurrency: 'ARS',
            price: minimo,
            priceSpecification: { '@type': 'PriceSpecification', priceCurrency: 'ARS', minPrice: minimo },
            url,
          },
        }),
      },
      {
        '@type': 'FAQPage',
        mainEntity: servicio.faq.map((f) => ({
          '@type': 'Question',
          name: f.pregunta,
          acceptedAnswer: { '@type': 'Answer', text: f.respuesta },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Servicios', item: `${SITE_URL}/#servicios` },
          { '@type': 'ListItem', position: 3, name: servicio.nombre, item: url },
        ],
      },
    ],
  }

  return (
    <>
      <PageMeta
        title={`${servicio.nombre} | SCdev`}
        description={descripcion}
        canonical={url}
        jsonLd={jsonLd}
      />
      <Navbar />
      <main id="contenido" tabIndex={-1} className="pt-24 md:pt-26">
        {/* Hero */}
        <section className="pt-16 pb-16 md:pt-24 md:pb-24 bg-[#0a0a0a] relative overflow-hidden">
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 30% 50%, rgba(211,47,47,0.06), transparent 60%)',
            }}
          />
          <div className="max-w-4xl mx-auto px-6 relative z-10">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-white/60 text-sm hover:text-white mb-8 transition-colors"
            >
              ← Volver al inicio
            </Link>

            <div
            >
              {(() => {
                const HeroIcon = INCLUDE_ICON_MAP[servicio.iconName]
                return HeroIcon ? (
                  <div className="inline-flex items-center justify-center w-14 h-14 rounded-lg bg-[#D32F2F]/10 border border-[#D32F2F]/20 mb-6">
                    <HeroIcon size={28} className="text-white/70" strokeWidth={1.5} />
                  </div>
                ) : null
              })()}
              <h1 className="text-4xl md:text-6xl font-bold mb-4">{servicio.nombre}</h1>
              <p className="text-white/60 text-xl mb-8">{servicio.descripcion}</p>

              <div className="inline-flex flex-col gap-1 bg-[#D32F2F]/10 border border-[#D32F2F]/30 px-6 py-4 rounded-2xl mb-8">
                <span className="text-2xl font-bold text-accent-text">{precio}</span>
                <span className="text-white/60 text-sm">{servicio.precioTipo}</span>
              </div>
              {textoPlan && <p className="text-white/70 mb-8 -mt-4">{textoPlan}</p>}

              <div className="flex flex-col sm:flex-row gap-3">
                <a
                  href={waLink}
                  onClick={() => track({ event: 'cta_whatsapp_click', location: 'servicio' })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto text-center bg-[#D32F2F] text-white px-8 py-4 rounded-lg font-semibold hover:bg-[#B71C1C] transition-all"
                >
                  Empezar este proyecto
                </a>
                <button
                  onClick={() => openContact(servicio.nombre)}
                  className="w-full sm:w-auto border border-white/20 text-white px-8 py-4 rounded-lg font-semibold hover:bg-white/5 transition-all"
                >
                  Formulario de contacto
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Incluye */}
        <section className="py-24 bg-[#111111]">
          <div className="max-w-6xl mx-auto px-6">
            <h2
              className="text-3xl font-bold mb-12"
            >
              ¿Qué incluye?
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {servicio.incluye.map((item) => (
                <div
                  key={item.titulo}
                  className="bg-white/[0.03] border border-white/[0.08] rounded-2xl p-6"
                >
                  {(() => {
                    const IncludeIcon = INCLUDE_ICON_MAP[item.iconName]
                    return IncludeIcon ? (
                      <IncludeIcon size={24} className="text-white/70 mb-3" strokeWidth={1.5} />
                    ) : null
                  })()}
                  <h3 className="font-bold mb-2">{item.titulo}</h3>
                  <p className="text-white/50 text-sm">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Plan mensual propio del servicio (solo Presencia Web Esencial) */}
        {servicio.plan && precioPlan && (
          <section className="py-24 bg-[#0a0a0a]" aria-labelledby="plan-titulo">
            <div className="max-w-6xl mx-auto px-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start bg-white/[0.03] border border-white/[0.08] rounded-2xl p-6 md:p-10">
                <div>
                  <h2 id="plan-titulo" className="text-3xl font-bold mb-3">{servicio.plan.nombre}</h2>
                  <p className="text-accent-text text-3xl font-bold">{precioPlan} <span className="text-white/60 text-base font-normal">por mes</span></p>
                  <p className="text-white/60 mt-3">{servicio.plan.alcance}</p>
                </div>
                <ul className="space-y-3">
                  {servicio.plan.incluye.map((item) => (
                    <li key={item} className="flex items-start gap-3 text-white/80">
                      <span aria-hidden="true" className="text-white/70 mt-1 flex-shrink-0">✓</span>
                      <span className={item.startsWith('30 minutos') ? 'font-bold text-white text-lg' : ''}>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* Para quién / No incluye */}
        <section className="py-24 bg-[#0a0a0a]">
          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
              <div
              >
                <h2 className="text-3xl font-bold mb-8">¿Para quién es?</h2>
                <ul className="space-y-3">
                  {servicio.paraQuien.map((item) => (
                    <li key={item} className="flex items-start gap-3 text-white/60">
                      <span className="text-white/70 mt-1 flex-shrink-0">✓</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div
              >
                <h2 className="text-3xl font-bold mb-8">No incluye</h2>
                <div className="bg-white/[0.03] border border-white/[0.08] rounded-2xl p-6">
                  <ul className="space-y-3">
                    {servicio.noIncluye.map((item) => (
                      <li key={item} className="flex items-start gap-3 text-white/50 text-sm">
                        <span className="text-white/60 mt-1 flex-shrink-0">✕</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Proceso */}
        <section className="py-24 bg-[#111111]">
          <div className="max-w-6xl mx-auto px-6">
            <h2
              className="text-3xl font-bold mb-12"
            >
              Cómo trabajamos
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              {servicio.proceso.map((paso) => (
                <div
                  key={paso.num}
                >
                  <div className="text-5xl font-mono font-bold text-white/70 mb-3">
                    {paso.num}
                  </div>
                  <h3 className="font-bold mb-2">{paso.titulo}</h3>
                  <p className="text-white/50 text-sm">{paso.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Stack */}
        <section className="py-24 bg-[#0a0a0a]">
          <div className="max-w-6xl mx-auto px-6">
            <h2
              className="text-3xl font-bold mb-12"
            >
              Tecnologías
            </h2>
            <div className="flex flex-wrap gap-8">
              {servicio.stack.map((tech) => (
                <div
                  key={tech.nombre}
                  className="flex flex-col items-center gap-2 transition-transform duration-200 hover:scale-110"
                >
                  <div className="w-16 h-16 bg-white/5 rounded-2xl p-3 flex items-center justify-center">
                    <img src={tech.icono} alt={tech.nombre} loading="lazy" decoding="async" width={40} height={40} className="w-full h-full object-contain" />
                  </div>
                  <span className="text-xs text-white/60">{tech.nombre}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="py-24 bg-[#111111]">
          <div className="max-w-4xl mx-auto px-6">
            <h2
              className="text-3xl font-bold mb-12"
            >
              Preguntas frecuentes
            </h2>
            <div className="space-y-4">
              {servicio.faq.map((item, i) => (
                <details
                  key={i}
                  className="group bg-white/[0.03] border border-white/[0.08] rounded-2xl overflow-hidden"
                >
                  <summary className="px-6 py-4 cursor-pointer font-semibold text-sm list-none flex items-center justify-between hover:bg-white/5 transition-colors">
                    {item.pregunta}
                    <span className="text-white/70 ml-4 flex-shrink-0">↓</span>
                  </summary>
                  <div className="px-6 pb-4 text-white/60 text-sm leading-relaxed">
                    {item.respuesta}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* CTA Final */}
        <section className="py-24 bg-[#0a0a0a]">
          <div className="max-w-4xl mx-auto px-6 text-center">
            <div
            >
              <h2 className="text-3xl md:text-5xl font-bold mb-4">¿Listo para arrancar?</h2>
              <p className="text-white/50 mb-8">
                Contanos tu proyecto y te respondemos en menos de 24hs.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <a
                  href={waLink}
                  onClick={() => track({ event: 'cta_whatsapp_click', location: 'servicio' })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto text-center bg-[#D32F2F] text-white px-8 py-4 rounded-lg font-semibold hover:bg-[#B71C1C] transition-all"
                >
                  Cotizar por WhatsApp
                </a>
                <button
                  onClick={() => openContact(servicio.nombre)}
                  className="w-full sm:w-auto border border-white/20 text-white px-8 py-4 rounded-lg font-semibold hover:bg-white/5 transition-all"
                >
                  Ir al formulario
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}

