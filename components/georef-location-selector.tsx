"use client"

import { useState, useEffect, useId } from "react"
import { Loader2 } from "lucide-react"

/**
 * Argentine provinces with their official Georef/INDEC ids.
 *
 * The lists used to come from apis.datos.gob.ar at checkout time, but that API
 * is slow and often down (requests hang for a minute or fail), which left the
 * selects empty and blocked the checkout. Provinces are now static and the
 * localities are served from /public/data/localidades/<id>.json, generated from
 * the official Georef bulk download (https://infra.datos.gob.ar/georef/localidades.json).
 */
const PROVINCES = [
  { id: "06", nombre: "Buenos Aires" },
  { id: "10", nombre: "Catamarca" },
  { id: "22", nombre: "Chaco" },
  { id: "26", nombre: "Chubut" },
  { id: "02", nombre: "Ciudad Autónoma de Buenos Aires" },
  { id: "14", nombre: "Córdoba" },
  { id: "18", nombre: "Corrientes" },
  { id: "30", nombre: "Entre Ríos" },
  { id: "34", nombre: "Formosa" },
  { id: "38", nombre: "Jujuy" },
  { id: "42", nombre: "La Pampa" },
  { id: "46", nombre: "La Rioja" },
  { id: "50", nombre: "Mendoza" },
  { id: "54", nombre: "Misiones" },
  { id: "58", nombre: "Neuquén" },
  { id: "62", nombre: "Río Negro" },
  { id: "66", nombre: "Salta" },
  { id: "70", nombre: "San Juan" },
  { id: "74", nombre: "San Luis" },
  { id: "78", nombre: "Santa Cruz" },
  { id: "82", nombre: "Santa Fe" },
  { id: "86", nombre: "Santiago del Estero" },
  { id: "94", nombre: "Tierra del Fuego" },
  { id: "90", nombre: "Tucumán" },
]

interface GeorefLocationSelectorProps {
  province: string
  locality: string
  onProvinceChange: (provinceId: string, provinceName: string) => void
  onLocalityChange: (localityName: string) => void
  disabled?: boolean
}

export function GeorefLocationSelector({
  province,
  locality,
  onProvinceChange,
  onLocalityChange,
  disabled = false,
}: GeorefLocationSelectorProps) {
  const [localities, setLocalities] = useState<string[]>([])
  const [loadingLocalities, setLoadingLocalities] = useState(false)
  const datalistId = useId()

  // Load locality suggestions when the province changes
  useEffect(() => {
    setLocalities([])
    if (!province) return

    let cancelled = false
    setLoadingLocalities(true)
    fetch(`/data/localidades/${province}.json`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: string[]) => {
        if (!cancelled) setLocalities(Array.isArray(data) ? data : [])
      })
      .catch((error) => console.error("Error loading localities:", error))
      .finally(() => {
        if (!cancelled) setLoadingLocalities(false)
      })

    return () => {
      cancelled = true
    }
  }, [province])

  const handleProvinceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const provinceId = e.target.value
    const provinceName = PROVINCES.find((p) => p.id === provinceId)?.nombre || ""
    onProvinceChange(provinceId, provinceName)
  }

  return (
    <div className="space-y-4">
      {/* Province Selector */}
      <div>
        <label className="block text-sm font-bold text-gros-black mb-2">Provincia *</label>
        <select
          value={province}
          onChange={handleProvinceChange}
          disabled={disabled}
          className="w-full px-3 py-2 border border-gray-300 rounded disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <option value="">Selecciona una provincia</option>
          {PROVINCES.map((prov) => (
            <option key={prov.id} value={prov.id}>
              {prov.nombre}
            </option>
          ))}
        </select>
      </div>

      {/* Locality: free text with suggestions, so a locality missing from the
          official list never blocks the checkout */}
      <div>
        <label className="block text-sm font-bold text-gros-black mb-2">Localidad *</label>
        <div className="relative">
          <input
            type="text"
            list={datalistId}
            value={locality}
            onChange={(e) => onLocalityChange(e.target.value)}
            disabled={disabled || !province}
            autoComplete="address-level2"
            placeholder={!province ? "Primero selecciona una provincia" : "Escribí tu localidad"}
            className="w-full px-3 py-2 border border-gray-300 rounded disabled:opacity-50 disabled:cursor-not-allowed"
          />
          <datalist id={datalistId}>
            {localities.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {loadingLocalities && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
