// Turns GPS coordinates into the nearest neighbourhood and town, using OpenStreetMap (Nominatim).
const cache = new Map()

export async function getPlaceName(lat, lng) {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`
  if (cache.has(key)) return cache.get(key)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 7000)
  try {
    const url =
      'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&addressdetails=1&accept-language=en' +
      `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error('Place lookup failed')
    const a = (await res.json()).address || {}

    const local = a.neighbourhood || a.quarter || a.suburb || a.village || a.hamlet
    const wider = a.town || a.city || a.city_district || a.county || a.state
    const place = [...new Set([local, wider].filter(Boolean))].join(', ') || null
    if (place) cache.set(key, place)
    return place
  } finally {
    clearTimeout(timer)
  }
}