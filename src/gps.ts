import { useEffect, useRef, useState } from 'react'
import type { P } from './geo'
export type Fix = { p: P; acc: number; at: number }
export type Gps = { fix: Fix | null; err: '' | 'denied' | 'unavailable'; now: number; retry: () => void }
export function useGps(on: boolean): Gps {
  const [fix, setFix] = useState<Fix | null>(null), [err, setErr] = useState<Gps['err']>(''), [now, setNow] = useState(Date.now()), [n, setN] = useState(0)
  const last = useRef(0)
  useEffect(() => {
    if (!on) return
    if (!navigator.geolocation) { setErr('unavailable'); return }
    let id: number | undefined
    const opt = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    const ok = (g: GeolocationPosition) => {
      // 백그라운드에서 돌아올 때 오는 묵은 위치는 측정 시각 그대로 기록한다. 시계가 어긋난 값은 수신 시각으로 본다.
      const at = g.timestamp > Date.now() || Date.now() - g.timestamp > 86400000 ? Date.now() : g.timestamp
      last.current = Date.now(); setErr(''); setFix({ p: [g.coords.longitude, g.coords.latitude], acc: g.coords.accuracy, at }); setNow(Date.now())
    }
    const bad = (e: GeolocationPositionError) => { if (e.code === 1) { setErr('denied'); setFix(null) } else if (e.code === 2) setErr('unavailable') }
    const start = () => { if (id !== undefined) navigator.geolocation.clearWatch(id); id = navigator.geolocation.watchPosition(ok, bad, opt) }
    const vis = () => { setNow(Date.now()); if (document.visibilityState === 'visible') start(); else if (id !== undefined) { navigator.geolocation.clearWatch(id); id = undefined } }
    start()
    document.addEventListener('visibilitychange', vis); addEventListener('pageshow', vis)
    // 가만히 있으면 안드로이드가 갱신을 멈추므로 8초 이상 조용하면 직접 요청
    const poll = setInterval(() => { setNow(Date.now()); if (document.visibilityState === 'visible' && Date.now() - last.current > 8000) { last.current = Date.now(); navigator.geolocation.getCurrentPosition(ok, bad, opt) } }, 2000)
    return () => { clearInterval(poll); if (id !== undefined) navigator.geolocation.clearWatch(id); document.removeEventListener('visibilitychange', vis); removeEventListener('pageshow', vis) }
  }, [on, n])
  return { fix, err, now, retry: () => setN((x) => x + 1) }
}
/** good ≤15m, rough ≤30m, 그 밖은 숫자를 숨긴다 */
export const quality = (g: Gps): 'none' | 'bad' | 'rough' | 'good' =>
  !g.fix ? 'none' : g.fix.acc > 30 || g.now - g.fix.at > 30000 ? 'bad' : g.fix.acc > 15 ? 'rough' : 'good'
