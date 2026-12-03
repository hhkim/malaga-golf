import mqtt from 'mqtt'
// 스코어 문서: 칸마다 마지막 수정이 이긴다(LWW). 종단간 암호화(AES-GCM) 후 공개 MQTT 중계 2곳에 보관.
// 위치 정보는 절대 포함하지 않는다.
export type Cell = { s: number | null; p: number | null; t: number }
export type Player = { name: string; tee: number; t: number }
export type Doc = { players: Record<string, Player>; cells: Record<string, Cell>; reset?: number }
export const empty = (): Doc => ({ players: {}, cells: {} })
const newer = <T extends { t: number }>(a: T | undefined, b: T) => !a || b.t > a.t || (b.t === a.t && JSON.stringify(b) > JSON.stringify(a))
export function merge(a: Doc, b: Doc): Doc {
  const r: Doc = { players: { ...a.players }, cells: { ...a.cells } }
  for (const k in b.players) if (newer(r.players[k], b.players[k])) r.players[k] = b.players[k]
  for (const k in b.cells) if (newer(r.cells[k], b.cells[k])) r.cells[k] = b.cells[k]
  // 새 경기 시각 이전 점수는 어느 기기에서 오든 버린다
  const z = Math.max(a.reset ?? 0, b.reset ?? 0)
  if (z) { r.reset = z; for (const k in r.cells) if (r.cells[k].t <= z) delete r.cells[k] }
  return r
}
export const stamp = (prev?: { t: number }, reset = 0) => Math.max(Date.now(), (prev?.t ?? 0) + 1, reset + 1)
export const resetAt = (d: Doc) => Math.max(Date.now(), (d.reset ?? 0) + 1, ...Object.values(d.cells).map((c) => c.t + 1))
const valid = (d: any): d is Doc => d && typeof d.players === 'object' && typeof d.cells === 'object'
export const newRoom = () => b64(crypto.getRandomValues(new Uint8Array(16)))
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sha = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt']

export class Sync {
  private clients: mqtt.MqttClient[] = []
  private key!: CryptoKey; private base = ''; private me = ''; private dead = false
  private seq = 0; private timer: any
  constructor(room: string, dev: string, private get: () => Doc, private onDoc: (d: Doc) => void, private onState: (ok: boolean) => void) { this.init(room, dev) }
  private async init(room: string, dev: string) {
    this.base = 'mlg26/' + b64((await sha('topic:' + room)).slice(0, 18))
    this.key = await crypto.subtle.importKey('raw', await sha('enc:' + room), 'AES-GCM', false, ['encrypt', 'decrypt'])
    this.me = this.base + '/' + dev
    if (this.dead) return
    for (const url of BROKERS) {
      const c = mqtt.connect(url, { reconnectPeriod: 4000, connectTimeout: 8000, keepalive: 30, clean: true, queueQoSZero: false })
      c.on('connect', () => { c.subscribe(this.base + '/+', { qos: 1 }); this.send(c) })
      c.on('message', (_t, buf) => { this.recv(buf as unknown as Uint8Array) })
      c.on('error', () => {})
      c.on('close', () => { if (!this.clients.some((x) => x.connected)) this.onState(false) })
      this.clients.push(c)
    }
    this.timer = setInterval(() => document.visibilityState === 'visible' && this.push(), 60000)
    document.addEventListener('visibilitychange', this.wake)
    addEventListener('online', this.wake)
  }
  private wake = () => { if (document.visibilityState === 'visible') this.clients.forEach((c) => (c.connected ? this.send(c) : c.reconnecting || c.reconnect())) }
  private async recv(buf: Uint8Array) {
    try {
      const u = new Uint8Array(buf)
      const d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, this.key, u.slice(12))))
      if (valid(d)) this.onDoc(d)
    } catch { /* 다른 사람이 보낸 쓰레기 값은 복호화에 실패하므로 무시 */ }
  }
  private async send(c: mqtt.MqttClient) {
    const n = this.seq, iv = crypto.getRandomValues(new Uint8Array(12))
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(JSON.stringify(this.get()))))
    const m = new Uint8Array(12 + ct.length); m.set(iv); m.set(ct, 12)
    if (c.connected) c.publish(this.me, m as any, { qos: 1, retain: true }, (e) => { if (!e && n === this.seq) this.onState(true) })
  }
  push() { this.seq++; if (!this.clients.some((c) => c.connected)) this.onState(false); this.clients.forEach((c) => c.connected && this.send(c)) }
  stop() { this.dead = true; clearInterval(this.timer); document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake); this.clients.forEach((c) => c.end(true)) }
}
