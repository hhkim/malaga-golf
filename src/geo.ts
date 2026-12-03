import raw from './course.json'
export type P = [number, number]
export type Hole = { n: number; par: number; hcp: number; len: number[]; line: P[]; green: P[]; gc: P; tees: { c: P; len: number; id: number }[] }
export const course = raw as unknown as { holes: Hole[]; features: GeoJSON.FeatureCollection; paths: { k: string; c: P[] }[]; hotel: P }
export const holes = course.holes
// OSM way 599937329 'Tienda de Golf'. 구장 코스 그림의 캐디마스터 위치와 일치
export const CLUB: P = [-4.47392, 36.65221]
// WGS84 타원체 기준 국소 평면 (1km 범위에서 오차 10cm 미만)
const K = Math.PI / 180, A = 6378137, E2 = 0.00669437999014, s2 = Math.sin(36.654 * K) ** 2
const N = A / Math.sqrt(1 - E2 * s2), M = (A * (1 - E2)) / (1 - E2 * s2) ** 1.5
export const KX = N * Math.cos(36.654 * K) * K, KY = M * K
export const xy = (p: P): P => [p[0] * KX, p[1] * KY]
export const ll = (p: P): P => [p[0] / KX, p[1] / KY]
export const dist = (a: P, b: P) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY)
export const bearing = (a: P, b: P) => (Math.atan2((b[0] - a[0]) * KX, (b[1] - a[1]) * KY) / K + 360) % 360
export const compass = (d: number) => ['북', '북동', '동', '남동', '남', '남서', '서', '북서'][Math.round(d / 45) % 8]
export const inside = (p: P, c: P[]) => {
  let r = false
  for (let i = 0, j = c.length - 1; i < c.length; j = i++)
    if (c[i][1] > p[1] !== c[j][1] > p[1] && p[0] < ((c[j][0] - c[i][0]) * (p[1] - c[i][1])) / (c[j][1] - c[i][1]) + c[i][0]) r = !r
  return r
}
export const lineDist = (p: P, l: P[]) => {
  const q = xy(p); let best = Infinity
  for (let i = 1; i < l.length; i++) {
    const a = xy(l[i - 1]), b = xy(l[i]), d = [b[0] - a[0], b[1] - a[1]]
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)))
    best = Math.min(best, Math.hypot(q[0] - a[0] - t * d[0], q[1] - a[1] - t * d[1]))
  }
  return best
}
/** 내 위치에서 그린 중앙을 잇는 선이 그린 경계와 만나는 앞/뒤 거리 */
export function greenDist(p: P, h: Hole) {
  const o = xy(p), g = xy(h.gc), L = Math.hypot(g[0] - o[0], g[1] - o[1])
  if (inside(p, h.green) || L < 1) return { front: null, center: L, back: null, on: true }
  const u = [(g[0] - o[0]) / L, (g[1] - o[1]) / L], ts: number[] = []
  for (let i = 1; i < h.green.length; i++) {
    const a = xy(h.green[i - 1]), b = xy(h.green[i]), e = [b[0] - a[0], b[1] - a[1]]
    const den = u[0] * e[1] - u[1] * e[0]
    if (Math.abs(den) < 1e-9) continue
    const w = [a[0] - o[0], a[1] - o[1]]
    const t = (w[0] * e[1] - w[1] * e[0]) / den, s = (w[0] * u[1] - w[1] * u[0]) / den
    if (s >= 0 && s <= 1 && t > 0) ts.push(t)
  }
  return { front: Math.min(...ts), center: L, back: Math.max(...ts), on: false }
}
export const nextTee = (h: Hole, tee: number) => h.tees.reduce((b, t) => (Math.abs(t.len - h.len[tee]) < Math.abs(b.len - h.len[tee]) ? t : b)).c
/** 위치로 홀 추천. 나란한 홀에서 잘못 바뀌지 않게 보수적으로 */
export function recommend(p: P, cur: number): number | null {
  for (const h of holes) if (h.n !== cur && h.tees.some((t) => dist(p, t.c) < 22)) {
    if (lineDist(p, holes[cur - 1].line) > 30 || dist(p, holes[cur - 1].gc) < 60) return h.n
  }
  if (lineDist(p, holes[cur - 1].line) < 75) return null
  const best = holes.map((h) => ({ n: h.n, d: lineDist(p, h.line) })).sort((a, b) => a.d - b.d)[0]
  return best.d < 35 && best.n !== cur ? best.n : null
}
// OSM 카트길/보행로 그래프
const key = (p: P) => p[0].toFixed(7) + ',' + p[1].toFixed(7)
const G = new Map<string, { p: P; e: [string, number][] }>()
const node = (p: P) => { const k = key(p); if (!G.has(k)) G.set(k, { p, e: [] }); return k }
for (const w of course.paths) for (let i = 1; i < w.c.length; i++) {
  const a = w.c[i - 1], b = w.c[i], n = Math.max(1, Math.ceil(dist(a, b) / 8))
  let prev = node(a)
  for (let j = 1; j <= n; j++) {
    const q: P = j === n ? b : [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]
    const k = node(q), d = dist(G.get(prev)!.p, q)
    G.get(prev)!.e.push([k, d]); G.get(k)!.e.push([prev, d]); prev = k
  }
}
/** 지도에 실제로 있는 길로만 경로 계산. 이어지지 않으면 null */
export function route(a: P, b: P): { pts: P[]; len: number } | null {
  const near = (p: P) => { let k = '', d = 40; for (const [q, v] of G) { const x = dist(p, v.p); if (x < d) { d = x; k = q } } return { k, d } }
  const s = near(a), t = near(b)
  if (!s.k || !t.k) return null
  const D = new Map([[s.k, 0]]), from = new Map<string, string>(), done = new Set<string>()
  for (;;) {
    let u = '', m = Infinity
    for (const [k, v] of D) if (!done.has(k) && v < m) { m = v; u = k }
    if (!u) return null
    if (u === t.k) break
    done.add(u)
    for (const [k, w] of G.get(u)!.e) if (m + w < (D.get(k) ?? Infinity)) { D.set(k, m + w); from.set(k, u) }
  }
  const pts: P[] = []
  for (let k: string | undefined = t.k; k; k = from.get(k)) pts.unshift(G.get(k)!.p)
  const len = D.get(t.k)! + s.d + t.d
  return len > dist(a, b) * 2.5 + 60 ? null : { pts, len }
}

/** 홀마다 보여 줄 도형 번호. 벙커 35m, 물 45m 안은 다른 홀 것이라도 남긴다 */
const ring = (f: GeoJSON.Feature) => (f.geometry as GeoJSON.Polygon).coordinates[0] as P[]
course.features.features.forEach((f, i) => { f.properties!.i = i })
export const holeFeatures: number[][] = holes.map((h) => {
  const pts: P[] = []
  for (let i = 1; i < h.line.length; i++) { const a = h.line[i - 1], b = h.line[i], n = Math.ceil(dist(a, b) / 5); for (let j = 0; j <= n; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]) }
  return course.features.features.filter((f) => {
    const r = ring(f), k = f.properties!.k, near = () => Math.min(...r.map((q) => lineDist(q, h.line)), ...pts.map((q) => (inside(q, r) ? 0 : lineDist(q, r))))
    if (k === 'green') return inside(h.gc, r)
    if (k === 'tee') return inside(h.line[0], r) || h.tees.some((t) => inside(t.c, r) || dist(t.c, r[0]) < 1)
    if (k === 'fairway') return pts.filter((q) => inside(q, r)).length >= 5
    return near() < (k === 'bunker' ? 35 : 45)
  }).map((f) => f.properties!.i as number)
})
/** 위성사진에서 현재 홀만 남기는 가림막 */
export function holeMask(h: Hole): GeoJSON.Feature {
  const c: P[] = [...h.line, ...h.green, ...h.tees.map((t) => t.c)].flatMap((q) => { const [x, y] = xy(q); return [...Array(16)].map((_, i): P => [x + 42 * Math.cos((i * Math.PI) / 8), y + 42 * Math.sin((i * Math.PI) / 8)]) }).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (l: P[]) => { const o: P[] = []; for (const q of l) { while (o.length > 1 && (o.at(-1)![0] - o.at(-2)![0]) * (q[1] - o.at(-2)![1]) - (o.at(-1)![1] - o.at(-2)![1]) * (q[0] - o.at(-2)![0]) <= 0) o.pop(); o.push(q) } o.pop(); return o }
  const hull = [...half(c), ...half([...c].reverse())]; hull.push(hull[0])
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-4.6, 36.55], [-4.3, 36.55], [-4.3, 36.75], [-4.6, 36.75], [-4.6, 36.55]], hull.map(ll).reverse()] } }
}

/** 색깔별 티 추정 위치: 가장 뒤 티(홀 선 시작점)에서 카드 거리 차이만큼 앞. 실측 좌표가 아님 */
export const teeSpot = (h: Hole, i: number): P => { const a = h.line[0], b = h.line[1], t = (h.len[0] - h.len[i]) / dist(a, b); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
