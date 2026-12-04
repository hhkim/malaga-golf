import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { holeFeatures, holeMask, teeSpot, CLUB, course, holes, xy, ll, bearing, type P } from './geo'
type Props = {
  mode: 'hole' | 'course'; hole: number; heading: number | null; tee: number; sat: boolean; around: boolean; me: P | null; acc: number; target: P; pinSet: boolean; pick: P | null; 
  guide: { tee: P; path: P[] | null; from: P | null } | null; nextTee: P | null; visible: boolean
  onTap: (p: P) => void; onHole: (n: number) => void; onBearing: (b: number) => void
}
const line = (c: P[], k: string): GeoJSON.Feature => ({ type: 'Feature', properties: { k }, geometry: { type: 'LineString', coordinates: c } })
const el = (cls: string, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d }

export default function MapView(p: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<maplibregl.Map | null>(null), [ready, setReady] = useState(false), [fail, setFail] = useState(false), [moved, setMoved] = useState(false)
  const cb = useRef(p); cb.current = p
  const mk = useRef<Record<string, maplibregl.Marker>>({}), labels = useRef<maplibregl.Marker[]>([])
  useEffect(() => {
    let m: maplibregl.Map
    try {
      m = new maplibregl.Map({
        container: box.current!, attributionControl: false, center: holes[0].gc, zoom: 16, maxZoom: 21, minZoom: 13, pitchWithRotate: false, touchPitch: false, doubleClickZoom: false,
        style: {
          version: 8,
          sources: {
            sat: { type: 'raster', tiles: [new URL('tiles/{z}/{x}/{y}.jpg', document.baseURI).href.replace(/%7B/g, '{').replace(/%7D/g, '}')], tileSize: 256, minzoom: 15, maxzoom: 18, bounds: [-4.479, 36.6475, -4.4645, 36.661] },
            f: { type: 'geojson', data: course.features },
            paths: { type: 'geojson', data: { type: 'FeatureCollection', features: course.paths.map((x) => line(x.c, x.k)) } },
            lines: { type: 'geojson', data: { type: 'FeatureCollection', features: holes.map((h) => ({ ...line(h.line, 'h'), properties: { n: h.n } })) } },
            mask: { type: 'geojson', data: holeMask(holes[0]) },
            dyn: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          },
          layers: [
            { id: 'bg', type: 'background', paint: { 'background-color': '#cfdcb0' } },
            { id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' } },
            ...(['fairway', 'tee', 'green', 'water_hazard', 'bunker'] as const).map((k) => ({
              id: k, type: 'fill' as const, source: 'f', filter: ['==', ['get', 'k'], k] as any,
              paint: { 'fill-color': { fairway: '#8fc46a', tee: '#5f9e4b', green: '#35b34a', water_hazard: '#3d8fe0', bunker: '#f6e3a1' }[k], 'fill-opacity': 1 },
            })),
            { id: 'mask', type: 'fill', source: 'mask', layout: { visibility: 'none' }, paint: { 'fill-color': '#cfdcb0', 'fill-antialias': false } },
            { id: 'edge', type: 'line', source: 'f', paint: { 'line-color': ['match', ['get', 'k'], 'bunker', '#b08a2e', 'water_hazard', '#1b5fae', 'green', '#0b6b22', 'tee', '#3b6b2c', '#6da24b'], 'line-width': 1.5 } },
            { id: 'teeedge', type: 'line', source: 'f', filter: ['==', ['get', 'k'], 'none'], paint: { 'line-color': '#fff', 'line-width': 1.5, 'line-gap-width': 2 } },
            { id: 'paths', type: 'line', source: 'paths', paint: { 'line-color': '#9a8f80', 'line-width': 2 } },
            { id: 'lines', type: 'line', source: 'lines', paint: { 'line-color': '#333', 'line-width': 1.5, 'line-dasharray': [3, 2] } },
            { id: 'cur', type: 'line', source: 'lines', filter: ['==', ['get', 'n'], -1], paint: { 'line-color': '#ff7a00', 'line-width': 5 } },
            { id: 'route', type: 'line', source: 'dyn', filter: ['==', ['get', 'k'], 'route'], paint: { 'line-color': '#7a1fd1', 'line-width': 6 } },
            { id: 'aimbg', type: 'line', source: 'dyn', filter: ['==', ['get', 'k'], 'aim'], paint: { 'line-color': '#000', 'line-width': 6 } },
            { id: 'aim', type: 'line', source: 'dyn', filter: ['==', ['get', 'k'], 'aim'], paint: { 'line-color': '#ffe600', 'line-width': 3 } },
            { id: 'straight', type: 'line', source: 'dyn', filter: ['==', ['get', 'k'], 'straight'], paint: { 'line-color': '#7a1fd1', 'line-width': 4, 'line-dasharray': [1.5, 1.5] } },
          ],
        },
      })
    } catch { setFail(true); return }
    map.current = m
    m.on('load', () => setReady(true))
    m.on('click', (e) => cb.current.onTap([e.lngLat.lng, e.lngLat.lat]))
    for (const ev of ['dragstart', 'zoomstart', 'rotatestart'] as const) m.on(ev, (e: any) => { if (e.originalEvent) setMoved(true) })
    m.on('rotate', () => cb.current.onBearing(m.getBearing()))
    const ro = new ResizeObserver(() => m.resize()); ro.observe(box.current!)
    return () => { ro.disconnect(); m.remove() }
  }, [])

  const fitPts = (pts: P[], deg: number, pad: [number, number, number, number]) => {
    const m = map.current!, W = box.current!.clientWidth, H = box.current!.clientHeight
    if (!W || !H) return
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
    const r = pts.map(xy).map(([x, y]) => [x * c - y * s, x * s + y * c])
    const x0 = Math.min(...r.map((q) => q[0])), x1 = Math.max(...r.map((q) => q[0])), y0 = Math.min(...r.map((q) => q[1])), y1 = Math.max(...r.map((q) => q[1]))
    const mpp = Math.max((x1 - x0) / (W - pad[1] - pad[3]), (y1 - y0) / (H - pad[0] - pad[2]), 0.08)
    const cx = (x0 + x1) / 2 + ((pad[1] - pad[3]) / 2) * mpp, cy = (y0 + y1) / 2 + ((pad[0] - pad[2]) / 2) * mpp
    const zoom = Math.log2((78271.517 * Math.cos((36.654 * Math.PI) / 180)) / mpp)
    m.jumpTo({ center: ll([cx * c + cy * s, -cx * s + cy * c]), bearing: deg, zoom, pitch: 0 })
  }
  const refit = () => {
    if (!map.current) return
    setMoved(false)
    if (p.mode === 'course') return fitPts(holes.flatMap((h) => [...h.line, ...h.green]), 38, [26, 30, 80, 76])
    const h = holes[p.hole - 1]
    if (p.guide) return fitPts([p.guide.tee, ...(p.guide.path ?? []), p.guide.from ?? holes[(p.hole + 16) % 18].gc], bearing(h.line[0], h.gc), [60, 60, 90, 60])
    fitPts([...h.line, ...h.green, ...h.tees.map((t) => t.c)], bearing(h.line[0], h.gc), [56, 24, 66, 24])
  }
  useEffect(() => { if (ready && p.visible) { map.current!.resize(); requestAnimationFrame(refit) } }, [ready, p.mode, p.hole, !!p.guide, p.visible])
  // 화면 크기(바텀시트, 주소창)가 달라져도 홀 전체가 보이게
  useEffect(() => { if (!ready) return; let t: any; const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(refit, 150) }); ro.observe(box.current!); return () => { clearTimeout(t); ro.disconnect() } }, [ready, p.mode, p.hole, !!p.guide])

  useEffect(() => {
    if (!ready) return
    const m = map.current!
    m.setLayoutProperty('sat', 'visibility', p.sat ? 'visible' : 'none')
    for (const k of ['fairway', 'tee', 'green', 'water_hazard', 'bunker']) m.setPaintProperty(k, 'fill-opacity', p.sat ? 0 : 1)
    const only = p.mode === 'hole' && !p.around, ids = only ? [...holeFeatures[p.hole - 1], ...(p.guide ? holeFeatures[(p.hole + 16) % 18] : [])] : []
    const inHole: any = ['in', ['get', 'i'], ['literal', ids]]
    for (const k of ['fairway', 'tee', 'green', 'water_hazard', 'bunker']) m.setFilter(k, only ? ['all', ['==', ['get', 'k'], k], inHole] : ['==', ['get', 'k'], k])
    m.setFilter('teeedge', ['all', ['==', ['get', 'k'], 'tee'], p.mode === 'hole' ? ['in', ['get', 'i'], ['literal', holeFeatures[p.hole - 1]]] : false])
    m.setFilter('edge', only ? inHole : null)
    m.setLayoutProperty('paths', 'visibility', p.mode === 'hole' && !p.guide ? 'none' : 'visible')
    ;(m.getSource('mask') as maplibregl.GeoJSONSource).setData(holeMask(holes[p.hole - 1]))
    m.setLayoutProperty('mask', 'visibility', only && p.sat && !p.guide ? 'visible' : 'none')
    m.setPaintProperty('edge', 'line-opacity', p.sat ? 0.9 : 1)
    m.setPaintProperty('lines', 'line-color', p.sat ? '#fff' : '#333')
    m.setFilter('cur', ['==', ['get', 'n'], p.mode === 'course' ? p.hole : -1])
    m.setFilter('lines', p.mode === 'course' ? ['!=', ['get', 'n'], p.hole] : ['==', ['get', 'n'], p.hole])
  }, [ready, p.sat, p.around, p.mode, p.hole, !!p.guide])

  useEffect(() => {
    if (!ready) return
    const m = map.current!, fs: GeoJSON.Feature[] = [], h = holes[p.hole - 1]
    if (p.mode === 'hole' && !p.guide) {
      const from = p.me ?? (p.pick ? h.line[0] : null)
      if (p.pick) { if (p.me) fs.push(line([p.me, p.pick], 'aim')); fs.push(line([p.pick, p.target], 'aim')) }
      else if (from) fs.push(line([from, p.target], 'aim'))
    }
    if (p.mode === 'hole' && p.guide) {
      if (p.guide.path) fs.push(line(p.guide.path, 'route'))
      if (p.guide.from) fs.push(line([p.guide.from, p.guide.tee], 'straight'))
    }
    ;(m.getSource('dyn') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: fs })
    const set = (k: string, at: P | null, make: () => HTMLElement, anchor: maplibregl.PositionAnchor = 'center') => {
      if (!at) { mk.current[k]?.remove(); delete mk.current[k]; return }
      if (!mk.current[k]) mk.current[k] = new maplibregl.Marker({ element: make(), anchor }).setLngLat(at).addTo(m)
      else mk.current[k].setLngLat(at)
    }
    set('me', p.me, () => el('mk-me', '<svg class="cone" width="84" height="84" viewBox="0 0 84 84"><path d="M42 42L20 6a42 42 0 0 1 44 0z" fill="#1467ff" fill-opacity=".5" stroke="#fff" stroke-width="1.5"/></svg><i></i>'))
    mk.current.me?.setRotationAlignment('map')
    set('pin', p.mode === 'hole' ? p.target : null, () => el('mk-pin', '<svg width="30" height="40" viewBox="0 0 30 40"><path d="M6 2v37" stroke="#111" stroke-width="3"/><path class="flag" d="M6 2l21 8-21 8z" stroke="#111" stroke-width="1.5"/></svg>'), 'bottom-left')
    mk.current.pin?.getElement().classList.toggle('set', p.pinSet)
    set('pick', p.mode === 'hole' && !p.guide ? p.pick : null, () => el('mk-pick'))
    set('tee', p.mode === 'hole' && p.guide ? p.guide.tee : null, () => el('mk-tee', '티'))
    set('next', p.mode === 'course' ? p.nextTee : null, () => el('mk-tee', '다음 티'), 'right')
    mk.current.next?.setOffset([-12, 0])
    set('club', p.mode === 'course' ? CLUB : null, () => el('mk-club', '골프숍·캐디마스터'))
  }, [ready, p.mode, p.hole, p.me, p.target, p.pinSet, p.pick, p.guide, p.nextTee])

  useEffect(() => {
    const m = mk.current.me
    if (!m) return
    m.getElement().classList.toggle('aim', p.heading !== null)
    if (p.heading !== null) m.setRotation(p.heading)
  }, [ready, p.heading, p.me])

  useEffect(() => {
    if (!ready) return
    labels.current.forEach((x) => x.remove()); labels.current = []
    if (p.mode !== 'course') {
      if (!p.guide) {
        const h = holes[p.hole - 1]
        for (const i of [0, 1, 2, 3].filter((x) => x !== p.tee).concat(p.tee)) labels.current.push(new maplibregl.Marker({ element: el('mk-dot c' + i + (i === p.tee ? ' mine' : '')) }).setLngLat(teeSpot(h, i)).addTo(map.current!))
        labels.current.push(new maplibregl.Marker({ element: el('mk-teebox', ['흰색', '노랑', '파랑', '빨강'][p.tee] + ' 티<small>(추정)</small>'), anchor: 'right', offset: [-16, 0] }).setLngLat(teeSpot(h, p.tee)).addTo(map.current!))
      }
      if (p.around) for (const h of holes) if (h.n !== p.hole) {
        const a = xy(h.line[0]), b = xy(h.gc)
        labels.current.push(new maplibregl.Marker({ element: el('mk-near', String(h.n)) }).setLngLat(ll([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])).addTo(map.current!))
      }
      return
    }
    const used: P[] = [xy(CLUB)]
    for (const h of holes) {
      const a = xy(h.line[0]), b = xy(h.gc), at = (t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      // 번호가 겹치지 않는 자리를 고른다
      const best = [0.25, 0.35, 0.45, 0.55].map((t) => ({ t, d: Math.min(...used.map((u) => Math.hypot(u[0] - at(t)[0], u[1] - at(t)[1]))) })).sort((x, y) => Math.min(y.d, 130) - Math.min(x.d, 130))[0]
      used.push(at(best.t)); const mid = ll(at(best.t))
      const e = el('mk-hole' + (h.n === p.hole ? ' on' : ''), String(h.n)); e.setAttribute('role', 'button'); e.setAttribute('aria-label', h.n + '번 홀로 이동')
      e.addEventListener('click', (ev) => { ev.stopPropagation(); cb.current.onHole(h.n) })
      labels.current.push(new maplibregl.Marker({ element: e }).setLngLat(mid).addTo(map.current!))
      const ar = el('mk-arrow', '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M11 2l8 17-8-5-8 5z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>')
      const t = ll([a[0] + (b[0] - a[0]) * 0.72, a[1] + (b[1] - a[1]) * 0.72])
      labels.current.push(new maplibregl.Marker({ element: ar, rotation: bearing(h.line.at(-2)!, h.gc), rotationAlignment: 'map' }).setLngLat(t).addTo(map.current!))
    }
  }, [ready, p.mode, p.hole, p.around, !!p.guide, p.tee])

  return (
    <div className="map">
      <div ref={box} className="mapbox" data-ready={ready} />
      {fail && <div className="mapfail">지도를 그릴 수 없습니다</div>}
      {moved && <div className="mapbtns"><button onClick={refit}>처음 화면</button></div>}
      <div className="attr">© OpenStreetMap · PNOA CC-BY 4.0 scne.es</div>
    </div>
  )
}
