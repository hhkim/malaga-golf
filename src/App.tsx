import { useEffect, useMemo, useRef, useState } from 'react'
import MapView from './MapView'
import { holes, dist, greenDist, nextTee, recommend, route, bearing, compass, lineDist, inside, type P } from './geo'
import { useGps, quality } from './gps'
import { Sync, empty, merge, newRoom, stamp, type Doc, type Cell } from './sync'

const TEES = [['흰색', '#fff', '#111'], ['노랑', '#ffe14d', '#111'], ['파랑', '#1f55b5', '#fff'], ['빨강', '#e0362c', '#fff']] as const
const SLOTS = [['p1', '나'], ['p2', '누나'], ['p3', '엄마']] as const
const LS = { get: (k: string) => { try { return JSON.parse(localStorage.getItem('mlg.' + k) ?? 'null') } catch { return null } }, set: (k: string, v: unknown) => { try { localStorage.setItem('mlg.' + k, JSON.stringify(v)) } catch { /* 저장 공간 없음 */ } } }
const hashRoom = () => location.hash.match(/[#&]r=([\w-]{16,})/)?.[1] ?? null
const rel = (n: number) => (n === 0 ? 'E' : n > 0 ? '+' + n : String(n))
const dev: string = LS.get('dev') ?? (() => { const d = newRoom(); LS.set('dev', d); return d })()

export default function App() {
  const [room, setRoom] = useState<string | null>(() => hashRoom() ?? LS.get('room'))
  useEffect(() => { const f = () => { const r = hashRoom(); if (r) setRoom(r) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { if (room) { LS.set('room', room); if (hashRoom() !== room) history.replaceState(null, '', '#r=' + room) } }, [room])
  if (!room) return <NoRoom onRoom={setRoom} />
  return <Round key={room} room={room} />
}
function useOffline() {
  const [ok, setOk] = useState(!!navigator.serviceWorker?.controller)
  useEffect(() => { const t = setInterval(() => setOk(!!navigator.serviceWorker?.controller), 1000); return () => clearInterval(t) }, [])
  return ok
}
const Offline = () => (useOffline() ? <p className="note ok">✓ 오프라인 준비 완료. 인터넷이 끊겨도 열립니다.</p> : <p className="note wait">지도를 저장하는 중입니다(1분쯤). 앱을 닫지 마세요.</p>)
function NoRoom({ onRoom }: { onRoom: (r: string) => void }) {
  const [v, setV] = useState('')
  const r = v.match(/r=([\w-]{16,})/)?.[1]
  return <div className="setup"><h1>말라가 골프</h1><p>가족에게 받은 링크를 붙여 넣으세요.</p>
    <input value={v} onChange={(e) => setV(e.target.value)} placeholder="https://…#r=…" />
    <button className="primary" disabled={!r} onClick={() => r && onRoom(r)}>같은 라운드로 들어가기</button>
    <button className="plain" onClick={() => onRoom(newRoom())}>새 라운드 만들기</button></div>
}

function Round({ room }: { room: string }) {
  const [doc, setDoc] = useState<Doc>(() => merge(empty(), LS.get('doc.' + room) ?? empty()))
  const ref = useRef(doc), sync = useRef<Sync | null>(null)
  const [synced, setSynced] = useState(false)
  const [me, setMe] = useState<string | null>(LS.get('me.' + room))
  const apply = (d: Doc, local: boolean) => { const m = merge(ref.current, d); ref.current = m; LS.set('doc.' + room, m); setDoc(m); if (local) sync.current?.push() }
  useEffect(() => {
    const s = new Sync(room, dev, () => ref.current, (d) => apply(d, false), setSynced); sync.current = s
    return () => s.stop()
  }, [room])
  if (!me) return <Setup doc={doc} onDone={(slot, name, tee) => { apply({ players: { [slot]: { name, tee, t: stamp(ref.current.players[slot]) } }, cells: {} }, true); LS.set('me.' + room, slot); setMe(slot) }} />
  return <Main room={room} doc={doc} me={me} synced={synced} reset={() => { setMe(null) }}
    setCell={(slot, n, c) => { const k = slot + '-' + n, old = ref.current.cells[k]; apply({ players: {}, cells: { [k]: { s: old?.s ?? null, p: old?.p ?? null, ...c, t: stamp(old) } } }, true) }} />
}
function Setup({ doc, onDone }: { doc: Doc; onDone: (s: string, n: string, t: number) => void }) {
  const [slot, setSlot] = useState(''), [name, setName] = useState(''), [tee, setTee] = useState(-1)
  const choose = (s: string, d: string) => { const q = doc.players[s]; setSlot(s); setName(q?.name ?? d); if (q) setTee(q.tee) }
  return <div className="setup"><h1>말라가 골프</h1>
    <h2>1. 누구세요?</h2><div className="row">{SLOTS.map(([s, d]) => <button key={s} className={slot === s ? 'sel' : ''} onClick={() => choose(s, d)}>{doc.players[s]?.name ?? d}{doc.players[s] && <small>참가 중</small>}</button>)}</div>
    {slot && <><h2>2. 표시할 이름</h2><input value={name} maxLength={8} onChange={(e) => setName(e.target.value)} /></>}
    {slot && <><h2>3. 사용할 티</h2><div className="row four">{TEES.map(([n, bg, fg], i) => <button key={n} style={{ background: bg, color: fg }} className={tee === i ? 'sel' : ''} onClick={() => setTee(i)}>{tee === i ? '✓ ' : ''}{n}<small>{[6259, 5935, 5588, 5308][i]}m</small></button>)}</div></>}
    <button className="primary" disabled={!slot || !name.trim() || tee < 0} onClick={() => onDone(slot, name.trim(), tee)}>시작</button>
    <Offline />
    <p className="note">위치는 이 휴대폰 안에서만 쓰이고 전송되지 않습니다.</p></div>
}

type Tab = 'hole' | 'course' | 'card'
function Main({ room, doc, me, synced, reset, setCell }: { room: string; doc: Doc; me: string; synced: boolean; reset: () => void; setCell: (s: string, n: number, c: Partial<Cell>) => void }) {
  const [tab, setTab] = useState<Tab>('hole'), [n, setN0] = useState<number>(() => LS.get('hole.' + room) ?? 1)
  const [sat, setSat0] = useState<boolean>(LS.get('sat') ?? false), [pins, setPins] = useState<Record<number, P>>(LS.get('pins.' + room) ?? {})
  const [pick, setPick] = useState<P | null>(null), [editPin, setEditPin] = useState(false), [guideOn, setGuide] = useState(false), [sheet, setSheet] = useState<{ s: string; n: number } | null>(null)
  const [brg, setBrg] = useState(0), [skip, setSkip] = useState(0), [note, setNote] = useState('')
  const gps = useGps(true), q = quality(gps)
  const tee = doc.players[me]?.tee ?? 1, h = holes[n - 1]
  const setN = (x: number, guide = false) => { setN0(x); LS.set('hole.' + room, x); setPick(null); setEditPin(false); setGuide(guide); setSkip(0) }
  const pos = q === 'good' || q === 'rough' ? gps.fix!.p : null
  const away = pos ? Math.min(...holes.map((x) => lineDist(pos, x.line))) : 0
  const onCourse = !!pos && away < 400, here = onCourse ? pos : null
  const pin = pins[n], target = pin ?? h.gc
  const gd = here ? greenDist(here, h) : null
  const far = !!here && lineDist(here, h.line) > 150
  const teeP = nextTee(h, tee), nx = holes[n % 18]
  const guide = useMemo(() => {
    if (!guideOn) return null
    const from = here, r = route(from ?? holes[(n + 16) % 18].gc, teeP)
    return { tee: teeP, path: r?.pts ?? null, len: r?.len ?? null, from }
  }, [guideOn, n, here?.[0], here?.[1], tee])
  useEffect(() => { if (guideOn && here && dist(here, teeP) < 18 && gps.fix!.acc < 20) setGuide(false) }, [guideOn, here?.[0], here?.[1]])
  const rec = here && q === 'good' ? recommend(here, n) : null
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 3500); return () => clearTimeout(t) }, [note])
  const show = (v: number | null | undefined) => (v == null || !isFinite(v) ? '–' : q === 'rough' ? '≈' + Math.round(v / 5) * 5 : String(Math.round(v)))
  const tap = (p: P) => {
    if (tab !== 'hole' || guideOn) return
    if (editPin) {
      if (!inside(p, h.green)) { setNote('그린 안쪽을 눌러 주세요'); return }
      const x = { ...pins, [n]: p }; setPins(x); LS.set('pins.' + room, x); setEditPin(false); setNote('핀 위치를 바꿨습니다'); return
    }
    setPick(p)
  }
  const ageS = gps.fix ? Math.max(0, Math.round((gps.now - gps.fix.at) / 1000)) : 0
  const status = gps.err === 'denied' ? '위치 권한이 꺼져 있습니다' : gps.err === 'unavailable' && q !== 'good' && q !== 'rough' ? '위치를 찾을 수 없습니다' : !gps.fix ? '위치 찾는 중…'
    : `GPS ±${Math.round(gps.fix.acc)}m · ${new Date(gps.fix.at).toLocaleTimeString('en-GB')}${ageS > 10 ? ` (${ageS}초 전)` : ''}`
  const warn = q === 'bad' ? (ageS > 30 ? '위치가 오래됐습니다. 갱신 중…' : 'GPS가 부정확해 거리를 숨겼습니다') : pos && !onCourse ? `코스에서 ${(away / 1000).toFixed(1)}km 떨어져 있습니다` : far ? `${n}번 홀에서 멀리 있습니다. 홀 번호를 확인하세요` : q === 'rough' ? '신호가 약해 대략적인 거리입니다' : ''
  const my = doc.cells[me + '-' + n]
  return (
    <div className="app">
      {tab !== 'card' && <header>
        <button className="nav" onClick={() => setN(((n + 16) % 18) + 1)} aria-label="이전 홀">‹</button>
        <div className="hd"><b>{n}<small>번 홀</small></b><span>Par <b>{h.par}</b></span><span>핸디캡 <b>{h.hcp}</b></span><span className="len"><i style={{ background: TEES[tee][1] }} /><b>{h.len[tee]}</b>m</span></div>
        <button className="nav" onClick={() => setN((n % 18) + 1)} aria-label="다음 홀">›</button>
      </header>}
      {tab === 'hole' && !guideOn && <section className={'dists ' + q}>
        <div><label>앞</label><b>{show(gd?.front)}</b></div>
        <div className="mid"><label>그린 중앙</label><b>{show(gd?.center)}</b></div>
        <div><label>뒤</label><b>{show(gd?.back)}</b></div>
        <div className="pin"><label>{pin ? '핀' : '핀(중앙)'}</label><b>{here ? show(dist(here, target)) : '–'}</b></div>
      </section>}
      {tab === 'hole' && guideOn && <section className="guide">
        {(() => { const a = here ?? holes[(n + 16) % 18].gc, b = bearing(a, teeP); return <>
          <span className="arw" style={{ transform: `rotate(${b - brg}deg)` }}>↑</span>
          <div><b>{n}번 홀 티까지 {Math.round(dist(a, teeP))}m</b><small>{compass(b)}쪽 · {here ? '현재 위치 기준' : '이전 그린 기준'} · {guide?.path ? `지도상 길 약 ${Math.round(guide.len! / 10) * 10}m (보라 실선)` : '지도에 길 정보 없음, 직선 방향만'}</small></div></> })()}
        <button onClick={() => setGuide(false)}>티 도착</button>
      </section>}
      {tab !== 'card' && <div className={'status ' + q} onClick={gps.retry}>{status}{warn && <b> {warn}</b>}</div>}
      {tab !== 'card' && gps.err === 'denied' && <div className="denied">아이폰: 설정 › 개인정보 보호 및 보안 › 위치 서비스 › Safari 웹사이트 → ‘앱을 사용하는 동안’과 ‘정확한 위치’ 켜기. 안드로이드: 주소창 왼쪽 아이콘 › 권한 › 위치 허용. <button onClick={() => location.reload()}>다시 시도</button></div>}
      {tab !== 'card' && rec && rec !== n && skip !== rec && <div className="rec"><span>지금 <b>{rec}번 홀</b>에 있는 것 같습니다</span><button onClick={() => setN(rec)}>{rec}번으로</button><button className="x" onClick={() => setSkip(rec)}>아니요</button></div>}
      <main className={tab === 'card' ? 'hide' : ''}>
        <MapView mode={tab === 'course' ? 'course' : 'hole'} visible={tab !== 'card'} hole={n} sat={sat} me={pos} acc={gps.fix?.acc ?? 0} target={target} pinSet={!!pin} pick={pick} editPin={editPin} guide={guide} nextTee={nextTee(nx, tee)} onTap={tap} onHole={(x) => { setN(x); setTab('hole') }} onBearing={setBrg} />
        <button className="satbtn" onClick={() => { setSat0(!sat); LS.set('sat', !sat) }}>{sat ? '단순 지도' : '위성 지도'}</button>
        {tab === 'hole' && !guideOn && <button className={'pinbtn' + (editPin ? ' on' : '')} onClick={() => { setPick(null); setEditPin(!editPin) }}>{editPin ? '취소' : '핀 설정'}</button>}
        {tab === 'hole' && editPin && <div className="tip">그린에서 핀 위치를 누르세요{pin && <button onClick={() => { const x = { ...pins }; delete x[n]; setPins(x); LS.set('pins.' + room, x); setEditPin(false) }}>중앙으로 되돌리기</button>}</div>}
        {tab === 'hole' && !editPin && !guideOn && !pick && !pin && <div className="tip small">목표: 그린 중앙 (오늘의 실제 핀 위치 아님)</div>}
        {tab === 'hole' && pick && <div className="tip two"><span>{here ? <>나 → 지점 <b>{show(dist(here, pick))}m</b></> : '내 위치 없음'}</span><span>지점 → {pin ? '핀' : '그린 중앙'} <b>{Math.round(dist(pick, target))}m</b></span><button onClick={() => setPick(null)}>✕</button></div>}
        {note && <div className="tip">{note}</div>}
      </main>
      {tab === 'hole' && <div className="act">
        <button className="score" onClick={() => setSheet({ s: me, n })}>{my?.s != null ? <>스코어 <b>{my.s}</b> ({rel(my.s - h.par)}) 수정</> : <>{n}번 홀 스코어 입력</>}</button>
        {n < 18 ? <button className="next" onClick={() => setN(n + 1, true)}>다음 홀 ›</button> : <button className="next" onClick={() => setTab('card')}>라운드 끝</button>}
      </div>}
      {tab === 'card' && <Card doc={doc} me={me} synced={synced} reset={reset} room={room} onCell={(s, x) => setSheet({ s, n: x })} />}
      <nav>{([['hole', '홀 지도'], ['course', '전체 코스'], ['card', '스코어카드']] as const).map(([t, l]) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>)}</nav>
      {sheet && <Sheet doc={doc} sel={sheet} setSel={setSheet} setCell={setCell} onNext={tab === 'hole' && sheet.n === n && n < 18 ? () => { setSheet(null); setN(n + 1, true) } : null} />}
    </div>)
}

function Sheet({ doc, sel, setSel, setCell, onNext }: { doc: Doc; sel: { s: string; n: number }; setSel: (s: { s: string; n: number } | null) => void; setCell: (s: string, n: number, c: Partial<Cell>) => void; onNext: (() => void) | null }) {
  const h = holes[sel.n - 1], c = doc.cells[sel.s + '-' + sel.n]
  const set = (x: Partial<Cell>) => setCell(sel.s, sel.n, x)
  const bump = (d: number) => set({ s: c?.s == null ? h.par : Math.max(1, Math.min(20, c.s + d)) })
  const quick = ([[-2, '이글'], [-1, '버디'], [0, '파'], [1, '보기'], [2, '더블'], [3, '트리플']] as const).filter(([d]) => h.par + d > 0)
  return <div className="shade" onClick={() => setSel(null)}><div className="sheet" onClick={(e) => e.stopPropagation()}>
    <div className="who">{SLOTS.map(([s, d]) => <button key={s} className={s === sel.s ? 'on' : ''} onClick={() => setSel({ ...sel, s })}>{doc.players[s]?.name ?? d}</button>)}</div>
    <div className="sh"><b>{sel.n}번 홀</b> Par {h.par}</div>
    <div className="big"><button aria-label="타수 빼기" onClick={() => bump(-1)}>−</button><div>{c?.s ?? '–'}<small>{c?.s != null ? rel(c.s - h.par) : '타수 미입력'}</small></div><button aria-label="타수 더하기" onClick={() => bump(1)}>＋</button></div>
    <div className="quick">{quick.map(([d, l]) => <button key={l} className={c?.s === h.par + d ? 'on' : ''} onClick={() => set({ s: h.par + d })}>{l}<b>{h.par + d}</b></button>)}</div>
    <div className="putt"><span>퍼팅 (선택)</span>{[0, 1, 2, 3, 4].map((x) => <button key={x} className={c?.p === x ? 'on' : ''} onClick={() => set({ p: c?.p === x ? null : x })}>{x}</button>)}</div>
    <div className="end"><button onClick={() => set({ s: null, p: null })}>지우기</button>{onNext && <button onClick={onNext}>다음 홀 안내</button>}<button className="primary" onClick={() => setSel(null)}>완료</button></div>
  </div></div>
}

function Card({ doc, me, synced, reset, room, onCell }: { doc: Doc; me: string; synced: boolean; reset: () => void; room: string; onCell: (s: string, n: number) => void }) {
  const [msg, setMsg] = useState('')
  const url = location.href.split('#')[0] + '#r=' + room
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: '말라가 골프 스코어', url }) } catch { /* 취소 */ } return }
    try { await navigator.clipboard.writeText(url); setMsg('링크를 복사했습니다') } catch { setMsg(url) }
  }
  const sum = (s: string, a: number, b: number) => { let t = 0, r = 0, c = 0, p = 0; for (const h of holes.slice(a, b)) { const x = doc.cells[s + '-' + h.n]; if (x?.s != null) { t += x.s; r += x.s - h.par; c++ } p += x?.p ?? 0 } return { t, r, c, p } }
  const row = (l: string, a: number, b: number, par: number) => <tr className="sum"><th>{l}</th><td>{par}</td>{SLOTS.map(([s]) => { const x = sum(s, a, b); return <td key={s}>{x.c ? <><b>{x.t}</b><small>{x.c}홀 · {rel(x.r)}</small></> : '–'}</td> })}</tr>
  const rows = (a: number, b: number) => holes.slice(a, b).map((h) => <tr key={h.n}><th>{h.n}</th><td>{h.par}</td>{SLOTS.map(([s]) => { const x = doc.cells[s + '-' + h.n], d = x?.s != null ? x.s - h.par : null
    return <td key={s}><button className={'cell ' + (d == null ? 'none' : d < 0 ? 'under' : d === 0 ? 'par' : 'over')} onClick={() => onCell(s, h.n)}>{x?.s ?? '·'}{x?.p != null && <small>퍼팅 {x.p}</small>}</button></td> })}</tr>)
  return <div className="card">
    <div className={'sync ' + (synced ? 'ok' : '')}>{synced ? '● 동기화됨' : '● 휴대폰에 저장됨 · 연결되면 자동 전송'}<button onClick={share}>가족에게 링크 공유</button></div>{msg && <div className="sync">{msg}</div>}
    <Offline />
    <table><thead><tr><th>홀</th><td>Par</td>{SLOTS.map(([s, d]) => { const x = sum(s, 0, 18); return <td key={s} className={s === me ? 'mine' : ''}>{doc.players[s]?.name ?? d}<b>{x.c ? rel(x.r) : '–'}</b></td> })}</tr></thead>
      <tbody>{rows(0, 9)}{row('전반', 0, 9, 35)}{rows(9, 18)}{row('후반', 9, 18, 37)}{row('합계', 0, 18, 72)}</tbody></table>
    <button className="plain" onClick={reset}>이름 · 티 바꾸기</button>
    <p className="note">거리·파·핸디캡: 구장 스코어카드(Old Course). 코스 지도: © OpenStreetMap 기여자(ODbL). 위성사진: PNOA CC-BY 4.0 scne.es. 스코어는 암호화해 공개 중계 서버를 거칩니다.</p>
  </div>
}
