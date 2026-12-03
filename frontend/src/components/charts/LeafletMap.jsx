import { useEffect, useRef } from 'react'
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'

// ── Sof Leaflet xarita komponenti (react-leaflet ishlatilmaydi) ───
export default function LeafletMap({ mapPersons, isDark, navigate }) {
  const mapRef = useRef(null)
  const mapInstanceRef = useRef(null)

  useEffect(() => {
    if (!mapRef.current) return

    // Eski instansni tozalash
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove()
      mapInstanceRef.current = null
    }

    const map = L.map(mapRef.current, {
      center: [41.2995, 69.2401],
      zoom: 6,
      scrollWheelZoom: false,
      zoomControl: true,
    })
    mapInstanceRef.current = map

    // Tile qatlam
    // Carto dark_all endi API kalit talab qiladi — tungi rejim OSM ustiga CSS filtr bilan
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
      className: isDark ? 'osm-tiles-dark' : '',
    }).addTo(map)

    // Markerlar
    mapPersons.forEach(loc => {
      const radius = Math.min(8 + loc.persons.length * 3, 24)
      const marker = L.circleMarker(loc.coords, {
        radius,
        fillColor: '#6366f1',
        fillOpacity: 0.85,
        color: 'white',
        weight: 2,
      }).addTo(map)

      const personLinks = loc.persons.slice(0, 5).map(p =>
        `<div style="font-size:calc(12px * var(--fs, 1));padding:3px 0;border-bottom:1px solid #f1f5f9;
          cursor:pointer;color:#4f46e5;" data-id="${p.id}">${p.full_name}</div>`
      ).join('')
      const extra = loc.persons.length > 5
        ? `<div style="font-size:calc(11px * var(--fs, 1));color:#94a3b8;margin-top:4px">+${loc.persons.length - 5} ta boshqa</div>`
        : ''

      marker.bindPopup(`
        <div style="min-width:160px;font-family:sans-serif">
          <div style="font-weight:800;margin-bottom:6px;font-size:calc(13px * var(--fs, 1))">📍 ${loc.place}</div>
          <div style="font-size:calc(11px * var(--fs, 1));color:#64748b;margin-bottom:8px">${loc.persons.length} ta shaxs</div>
          ${personLinks}${extra}
        </div>
      `)

      // Popup ichidagi shaxs nomlariga klik
      marker.on('popupopen', () => {
        setTimeout(() => {
          document.querySelectorAll('[data-id]').forEach(el => {
            el.addEventListener('click', () => navigate(`/persons/${el.dataset.id}`))
          })
        }, 50)
      })
    })

    // Barcha markerlar ko'rinadigan qilib yaqinlashtirish (konteyner o'lchami aniq bo'lgach)
    const fit = () => {
      map.invalidateSize()
      if (mapPersons.length > 1) {
        map.fitBounds(L.latLngBounds(mapPersons.map(l => l.coords)), { padding: [50, 50], maxZoom: 8 })
      } else if (mapPersons.length === 1) {
        map.setView(mapPersons[0].coords, 8)
      }
    }
    fit()
    const fitTimer = setTimeout(fit, 120)

    return () => {
      clearTimeout(fitTimer)
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
      }
    }
  }, [mapPersons, isDark])

  return (
    <div>
      <div ref={mapRef} style={{
        borderRadius: 14, overflow: 'hidden', height: 'min(480px, 62vh)', minHeight: 320,
        border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
      }} />
    </div>
  )
}
