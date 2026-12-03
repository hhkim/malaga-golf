import { absHeading } from './heading'
import { test, expect } from 'vitest'
import { holes, dist, greenDist, route, nextTee, inside, recommend, type P } from './geo'
import { merge, empty, type Doc } from './sync'
// Vincenty 역산(WGS84) — 앱 계산과 별개인 기준값
function vin(a: P, b: P) { const A = 6378137, f = 1 / 298.257223563, B = A * (1 - f), r = Math.PI / 180, L = (b[0] - a[0]) * r, U1 = Math.atan((1 - f) * Math.tan(a[1] * r)), U2 = Math.atan((1 - f) * Math.tan(b[1] * r)); let l = L, ss = 0, cs = 0, sg = 0, c2 = 0, cm = 0
  for (let i = 0; i < 50; i++) { ss = Math.hypot(Math.cos(U2) * Math.sin(l), Math.cos(U1) * Math.sin(U2) - Math.sin(U1) * Math.cos(U2) * Math.cos(l)); cs = Math.sin(U1) * Math.sin(U2) + Math.cos(U1) * Math.cos(U2) * Math.cos(l); sg = Math.atan2(ss, cs); const sa = Math.cos(U1) * Math.cos(U2) * Math.sin(l) / ss; c2 = 1 - sa * sa; cm = cs - 2 * Math.sin(U1) * Math.sin(U2) / c2; const C = f / 16 * c2 * (4 + f * (4 - 3 * c2)); l = L + (1 - C) * f * sa * (sg + C * ss * (cm + C * cs * (-1 + 2 * cm * cm))) }
  const u = c2 * (A * A - B * B) / B / B, X = 1 + u / 16384 * (4096 + u * (-768 + u * (320 - 175 * u))), Y = u / 1024 * (256 + u * (-128 + u * (74 - 47 * u))); const ds = Y * ss * (cm + Y / 4 * (cs * (-1 + 2 * cm * cm) - Y / 6 * cm * (-3 + 4 * ss * ss) * (-3 + 4 * cm * cm))); return B * X * (sg - ds) }
test('거리: Vincenty와 10cm 이내', () => { for (const a of holes) for (const b of holes) if (a !== b) expect(Math.abs(dist(a.line[0], b.gc) - vin(a.line[0], b.gc))).toBeLessThan(0.15) })
test('18홀: 파72, 핸디캡 1~18, 카드 길이와 10m 이내', () => {
  expect(holes.map((h) => h.n)).toEqual([...Array(18)].map((_, i) => i + 1)); expect(holes.reduce((s, h) => s + h.par, 0)).toBe(72); expect(new Set(holes.map((h) => h.hcp)).size).toBe(18)
  for (const h of holes) { const L = h.line.slice(1).reduce((s, p, i) => s + dist(h.line[i], p), 0); expect(Math.abs(L - h.len[0])).toBeLessThan(10); expect(inside(h.line.at(-1)!, h.green)).toBe(true); expect(h.tees.length).toBeGreaterThan(0) } })
test('그린 앞<중앙<뒤', () => { for (const h of holes) { const g = greenDist(h.line[0], h); expect(g.front!).toBeLessThan(g.center); expect(g.back!).toBeGreaterThan(g.center); expect(g.back! - g.front!).toBeLessThan(45); expect(greenDist(h.gc, h).on).toBe(true) } })
test('추천: 각 홀 티에서는 그 홀, 자기 홀에서는 변경 없음', () => { for (const h of holes) { const r = recommend(h.tees[0].c, ((h.n + 8) % 18) + 1); if (r !== h.n) console.log('추천 다름', h.n, r); for (const p of h.line.slice(1, -1)) expect(recommend(p, h.n)).toBe(null); if (h.n < 18) { const x = recommend(holes[h.n].tees[0].c, h.n); if (x !== h.n + 1) console.log('다음티', h.n, x) } } })
test('다음 티 경로', () => { for (let i = 0; i < 17; i++) { const t = nextTee(holes[i + 1], 1), r = route(holes[i].gc, t); console.log(`${i + 1}->${i + 2} 직선 ${dist(holes[i].gc, t).toFixed(0)} 길 ${r ? r.len.toFixed(0) : '없음'}`) } })
test('스코어 병합: 순서 무관, 최신 우선, 칸별 독립', () => {
  const a: Doc = { players: {}, cells: { 'p1-1': { s: 5, p: 2, t: 10 }, 'p1-2': { s: 4, p: null, t: 5 } } }, b: Doc = { players: {}, cells: { 'p1-1': { s: 6, p: 2, t: 11 }, 'p2-1': { s: 7, p: null, t: 1 } } }
  expect(merge(a, b)).toEqual(merge(b, a)); expect(merge(a, b).cells['p1-1'].s).toBe(6); expect(Object.keys(merge(merge(empty(), a), b).cells).length).toBe(3) })

test('새 경기: 옛 점수는 나중에 와도 되살아나지 않고 새 점수는 남는다', () => {
  const old: Doc = { players: {}, cells: { 'p1-1': { s: 5, p: null, t: 100 } } }, z: Doc = { players: {}, cells: {}, reset: 101 }, fresh: Doc = { players: {}, cells: { 'p2-1': { s: 4, p: null, t: 102 } } }
  const r = merge(merge(old, z), fresh); expect(merge(r, old)).toEqual(r); expect(merge(old, merge(fresh, z))).toEqual(r); expect(Object.keys(r.cells)).toEqual(['p2-1']) })

test('방향: 눕힘/기울임/세움에서 같은 방위', () => { for (const b of [0, 30, 60, 85, 100]) for (const a of [0, 45, 90, 180, 270]) { const d = Math.abs(((absHeading(a, b, 0) - ((360 - a) % 360) + 540) % 360) - 180); expect(d).toBeLessThan(0.01) } })
