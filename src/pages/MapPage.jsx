import { useEffect, useRef, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet'
import {
  getReports, createReport, confirmReport, restoreReport, saveMyLocation, subscribeToReportChanges,
} from '../api'
import { getPlaceName } from '../geocode'
import FlyOnce from '../components/FlyOnce'
import CommunityChat from '../components/CommunityChat'
import MapHud from '../components/MapHud'
import useAuth from '../hooks/useAuth'
import { timeLeft } from '../utils/time'

let infoShownOnce = false

const COLORS = { pending: '#fbc02d', verified: '#e53935', restored: '#43a047' }
const DEFAULT_CENTER = [6.5244, 3.3792]
const VIEW_KEY = 'pcbMapView'
const BOUNDS = [[-85, -180], [85, 180]]
const NEED_GPS =
  'We need your exact (GPS) location to do this. Allow location access in your browser settings, then try again.'

async function getIpInfo() {
  const res = await fetch('https://ipapi.co/json/')
  const d = await res.json()
  return { ip: d.ip, lat: d.latitude, lng: d.longitude }
}

export default function MapPage() {
  const { refreshProfile } = useAuth()
  const [reports, setReports] = useState([])
  const [me, setMe] = useState(null)
  const [ip, setIp] = useState('')
  const [showInfo, setShowInfo] = useState(() => !infoShownOnce)
  const [holding, setHolding] = useState(false)
  const [view, setView] = useState(() => (localStorage.getItem(VIEW_KEY) === 'satellite' ? 'satellite' : 'street'))
  const [showLayers, setShowLayers] = useState(false)
  const holdTimer = useRef(null)
  const mapRef = useRef(null)

  const myActive = reports.find((r) => r.mine && r.status !== 'restored')

  // IP / location chip shows for 10 seconds
  useEffect(() => {
    if (!showInfo) return
    infoShownOnce = true
    const timer = setTimeout(() => setShowInfo(false), 10000)
    return () => clearTimeout(timer)
  }, [showInfo])

  useEffect(() => () => clearTimeout(holdTimer.current), [])

  // Load reports now, again instantly whenever anyone reports, and every 30 seconds as a backup
  useEffect(() => {
    function load() {
      getReports().then(setReports).catch(console.error)
    }
    load()
    const unsubscribe = subscribeToReportChanges(load)
    const timer = setInterval(load, 30000)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  }, [])

  // Find the user: GPS first, IP as a fallback, and save it for the admins
  useEffect(() => {
    let ipValue = ''
    const ipPromise = getIpInfo().catch(() => null)
    ipPromise.then((info) => {
      if (info) {
        ipValue = info.ip
        setIp(info.ip)
      }
    })

    function apply(lat, lng, source) {
      setMe({ lat, lng, source })
      ipPromise.then(() => saveMyLocation(lat, lng, ipValue))
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => apply(pos.coords.latitude, pos.coords.longitude, 'GPS'),
      async () => {
        const info = await ipPromise
        if (info) apply(info.lat, info.lng, 'IP (approximate)')
      },
      { enableHighAccuracy: true },
    )

    return () => navigator.geolocation.clearWatch(watchId)
  }, [])

  async function refresh() {
    try {
      setReports(await getReports())
    } catch (err) {
      console.error(err)
    }
  }

  async function handleReport() {
    if (!me || me.source !== 'GPS') return alert(NEED_GPS)
    try {
      // the report is placed where the user really is, named after the nearest town
      const place = await getPlaceName(me.lat, me.lng).catch(() => null)
      await createReport(me.lat, me.lng, place)
      await refresh()
    } catch (err) {
      alert(err.message)
    }
  }

  async function handleConfirm(id) {
    if (!me || me.source !== 'GPS') return alert(NEED_GPS)
    try {
      await confirmReport(id, me.lat, me.lng)
      await refresh()
      refreshProfile()
    } catch (err) {
      alert(err.message)
    }
  }

  function chooseView(next) {
    setShowLayers(false)
    setView(next)
    localStorage.setItem(VIEW_KEY, next)
  }

  // Hold the button for 1.5 seconds to say the light is back
  function startHold() {
    if (!myActive) return
    const id = myActive.id
    setHolding(true)
    holdTimer.current = setTimeout(async () => {
      setHolding(false)
      try {
        await restoreReport(id)
        await refresh()
        refreshProfile()
      } catch (err) {
        alert(err.message)
      }
    }, 1500)
  }

  function cancelHold() {
    clearTimeout(holdTimer.current)
    setHolding(false)
  }

  return (
    <div className="map-wrap">
      <MapContainer
        ref={mapRef}
        center={DEFAULT_CENTER}
        zoom={13}
        minZoom={3}
        maxBounds={BOUNDS}
        maxBoundsViscosity={1}
        zoomControl={false}
        style={{ height: '100%' }}
      >
        {view === 'street' ? (
          <TileLayer
            key="street"
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            noWrap
            bounds={BOUNDS}
          />
        ) : (
          <>
            <TileLayer
              key="sat"
              attribution="Tiles &copy; Esri, Maxar, Earthstar Geographics"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
              noWrap
              bounds={BOUNDS}
            />
            <TileLayer
              key="sat-labels"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
              noWrap
              bounds={BOUNDS}
            />
          </>
        )}
        <FlyOnce me={me} />
        {me && (
          <CircleMarker
            center={[me.lat, me.lng]}
            radius={8}
            pathOptions={{ color: '#fff', fillColor: '#2979ff', fillOpacity: 1 }}
          >
            <Popup>You are here ({me.source})</Popup>
          </CircleMarker>
        )}
        {reports.map((r) => (
          <CircleMarker
            key={r.id}
            center={[r.lat, r.lng]}
            radius={14}
            pathOptions={{ color: COLORS[r.status], fillColor: COLORS[r.status], fillOpacity: 0.7 }}
          >
            <Popup>
              <b>Status:</b> {r.status}<br />
              {r.place && <><b>Place:</b> {r.place}<br /></>}
              <b>Confirmations:</b> {r.confirmations}<br />
              {r.mine && <i>This is your report</i>}
              {!r.mine && r.status === 'pending' && (
                <button onClick={() => handleConfirm(r.id)}>Yes, no light here</button>
              )}
              {r.expires_at && <div className="popup-faded">Disappears in {timeLeft(r.expires_at)}</div>}
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>

      <div className="zoom-ctl">
        <button type="button" aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()}>−</button>
      </div>

      {showInfo && (
        <div className="info-chip">
          IP: {ip || '...'} · Location: {me ? me.source : 'finding...'}
        </div>
      )}

      {me && me.source !== 'GPS' && (
        <div className="gps-warning">
          Your exact location is off. Allow GPS in your browser to report or confirm outages.
        </div>
      )}

      {myActive ? (
        <button
          className={holding ? 'btn report-btn restore-btn holding' : 'btn report-btn restore-btn'}
          onPointerDown={startHold}
          onPointerUp={cancelHold}
          onPointerLeave={cancelHold}
          onPointerCancel={cancelHold}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="hold-fill" />
          <span className="hold-label">Hold to say light is back</span>
        </button>
      ) : (
        <button className="btn report-btn" onClick={handleReport}>REPORT POWER CUT</button>
      )}

      <MapHud>
        <div className="layers-wrap">
          <button
            type="button"
            className="layers-btn"
            aria-label="Map layers"
            aria-expanded={showLayers}
            onClick={() => setShowLayers((open) => !open)}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m12 3 9 5-9 5-9-5 9-5z" />
              <path d="m3 13 9 5 9-5" />
              <path d="m3 17.5 9 5 9-5" opacity="0.55" />
            </svg>
                      <span className="layers-badge" aria-hidden="true">
            {view === 'street' ? (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" />
                <path d="M9 4v14M15 6v14" />
              </svg>
            ) : (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
              </svg>
            )}
          </span>
          </button>
          {showLayers && (
            <div className="layers-menu">
              <button type="button" className={view === 'street' ? 'active' : ''} onClick={() => chooseView('street')}>
                Street
              </button>
              <button type="button" className={view === 'satellite' ? 'active' : ''} onClick={() => chooseView('satellite')}>
                Satellite
              </button>
            </div>
          )}
        </div>
      </MapHud>
      <CommunityChat room="power" title="Power Community" />
    </div>
  )
}