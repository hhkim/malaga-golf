import { useEffect, useState } from 'react'
/** 안드로이드: 눕혀도 세워도 되게 휴대폰 위쪽 축과 뒷면 축의 수평 방향을 합친다 */
export function absHeading(alpha: number, beta: number, gamma: number) {
  const r = Math.PI / 180, sX = Math.sin(beta * r), cX = Math.cos(beta * r), sY = Math.sin(gamma * r), cY = Math.cos(gamma * r), sZ = Math.sin(alpha * r), cZ = Math.cos(alpha * r)
  return (Math.atan2(-sZ * cX - cZ * sY - cY * sZ * sX, cZ * cX - sZ * sY + cZ * cY * sX) / r + 360) % 360
}
/** 휴대폰이 향한 방향(북 0, 동 90). 모르거나 믿을 수 없으면 null */
export function useHeading(): number | null {
  const [h, setH] = useState<number | null>(null)
  useEffect(() => {
    let x = 0, y = 0, has = false, last = 0, shown: number | null = null, sent = 0
    const set = (v: number | null) => { shown = v; setH(v) }
    const feed = (deg: number) => {
      const a = ((deg + (screen.orientation?.angle ?? 0)) * Math.PI) / 180, k = has ? 0.25 : 1
      x += (Math.cos(a) - x) * k; y += (Math.sin(a) - y) * k; has = true; last = Date.now()
      const v = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
      if (last - sent > 80 && (shown === null || Math.abs(((v - shown + 540) % 360) - 180) > 1.5)) { sent = last; set(v) }
    }
    const ios = (e: any) => { if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0 && !(e.webkitCompassAccuracy < 0) && !(e.webkitCompassAccuracy > 45)) feed(e.webkitCompassHeading) }
    const abs = (e: DeviceOrientationEvent) => { if (e.alpha != null && e.beta != null && e.gamma != null) feed(absHeading(e.alpha, e.beta, e.gamma)) }
    addEventListener('deviceorientation', ios); addEventListener('deviceorientationabsolute' as any, abs)
    // 아이폰은 화면을 누른 순간에만 허용을 물을 수 있다
    const req = (window as any).DeviceOrientationEvent?.requestPermission
    const ask = () => { req.call((window as any).DeviceOrientationEvent).then(() => removeEventListener('click', ask, true)).catch(() => {}) }
    if (req) addEventListener('click', ask, true)
    const t = setInterval(() => { if (shown !== null && Date.now() - last > 3000) { has = false; x = y = 0; set(null) } }, 1000)
    return () => { clearInterval(t); removeEventListener('deviceorientation', ios); removeEventListener('deviceorientationabsolute' as any, abs); removeEventListener('click', ask, true) }
  }, [])
  return h
}
