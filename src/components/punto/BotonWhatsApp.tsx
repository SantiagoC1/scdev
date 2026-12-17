import { useEffect, useRef, useState } from 'react'
import { buildWALink } from '../../hooks/useSheetConfig'

/**
 * "Seguir por WhatsApp" en dos pasos: primero muestra el mensaje que se va a precargar (editable) y recién después abre
 * WhatsApp. Se abre con window.open y no con un <a href>: el mensaje lleva el resumen de la charla, y en un href
 * quedaría en el DOM al alcance del seguimiento de clics de GTM.
 */
export default function BotonWhatsApp({ numero, texto, onAbrir }: { numero: string; texto: string; onAbrir: () => void }) {
  const [borrador, setBorrador] = useState<string | null>(null)
  const caja = useRef<HTMLDivElement>(null)
  const abierto = borrador !== null

  useEffect(() => {
    if (abierto) caja.current?.scrollIntoView({ block: 'nearest' })
  }, [abierto])

  if (borrador === null)
    return (
      <button
        type="button"
        onClick={() => setBorrador(texto)}
        className="inline-flex min-h-11 items-center justify-center self-start rounded-lg bg-[#D32F2F] px-4 text-sm font-semibold text-white hover:bg-[#B71C1C] transition-colors"
      >
        Seguir por WhatsApp
      </button>
    )

  const abrir = () => {
    onAbrir()
    window.open(buildWALink(numero, borrador), '_blank', 'noopener,noreferrer')
  }

  return (
    <div ref={caja} className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-[#161618] p-3">
      <label className="flex flex-col gap-2 text-xs text-white/70">
        Este es el mensaje para el equipo. Revisalo y cambiá lo que quieras.
        <textarea
          value={borrador}
          onChange={(e) => setBorrador(e.target.value)}
          rows={6}
          maxLength={900}
          autoFocus
          className="w-full resize-none rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-base text-white focus:border-white/40"
        />
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={abrir}
          disabled={!borrador.trim()}
          className="min-h-11 flex-1 rounded-lg bg-[#D32F2F] px-3 text-sm font-semibold text-white hover:bg-[#B71C1C] disabled:opacity-40 transition-colors"
        >
          Abrir WhatsApp
        </button>
        <button
          type="button"
          onClick={() => setBorrador(null)}
          className="min-h-11 rounded-lg border border-white/20 px-3 text-sm text-white hover:bg-white/5 transition-colors"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}
