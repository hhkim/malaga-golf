import { useEffect, useMemo, useRef, useState } from 'react'
import MapView from './MapView'
import { holes, dist, greenDist, nextTee, recommend, route, bearing, compass, lineDist, inside, type P } from './geo'
import { useHeading } from './heading'
import { useGps, quality } from './gps'
import { Sync, empty, merge, newRoom, stamp, resetAt, type Doc, type Cell } from './sync'

const TEES = [['흰색', '#fff', '#111'], ['노랑', '#ffe14d', '#111'], ['파랑', '#1f55b5', '#fff'], ['빨강', '#e0362c', '#fff']] as const
const SLOTS = [['p1', '나'], ['p2', '누나'], ['p3', '엄마']] as const
const LS = { get: (k: string) => { try { return JSON.parse(localStorage.getItem('mlg.' + k) ?? 'null') } catch { return null } }, set: (k: string, v: unknown) => { try { localStorage.setItem('mlg.' + k, JSON.stringify(v)) } catch { /* 저장 공간 없음 */ } } }
const hashRoom = () => location.hash.match(/[#&]r=([\w-]{16,})/)?.[1] ?? null
const rel = (n: number) => (n === 0 ? 'E' : n > 0 ? '+' + n : String(n))
const dev: string = LS.get('dev') ?? (() => { const d = newRoom(); LS.set('dev', d); return d })()

export default function App() {
  const heading = useHeading()
  const [room, setRoom] = useState<string | null>(() => hashRoom() ?? LS.get('room'))
  useEffect(() => { const f = () => { const r = hashRoom(); if (r) setRoom(r) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { if (room) { LS.set('room', room); if (hashRoom() !== room) history.replaceState(null, '', '#r=' + room) } }, [room])
  if (!room) return <NoRoom onRoom={setRoom} />
  return <Round key={room} room={room} heading={heading} />
}
function useOffline() {
  const [ok, setOk] = useState(!!navigator.serviceWorker?.controller)
  useEffect(() => { const t = setInterval(() => setOk(!!navigator.serviceWorker?.controller), 1000); return () => clearInterval(t) }, [])
  return ok
}
const Offline = () => (useOffline() ? <p className="note ok">✓ 오프라인 준비 완료</p> : <p className="note wait">저장 중(1분) · 닫지 마세요</p>)
function NoRoom({ onRoom }: { onRoom: (r: string) => void }) {
  const [v, setV] = useState('')
  const r = v.match(/r=([\w-]{16,})/)?.[1]
  return <div className="setup"><h1>말라가 골프</h1><p>가족에게 받은 링크를 붙여 넣으세요.</p>
    <input value={v} onChange={(e) => setV(e.target.value)} placeholder="https://…#r=…" />
    <button className="primary" disabled={!r} onClick={() => r && onRoom(r)}>같은 라운드로 들어가기</button>
    <button className="plain" onClick={() => onRoom(newRoom())}>새 라운드 만들기</button></div>
}

function Round({ room, heading }: { room: string; heading: number | null }) {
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
  return <Main heading={heading} room={room} doc={doc} me={me} synced={synced} reset={() => { setMe(null) }}
    setCell={(slot, n, c) => { const k = slot + '-' + n, old = ref.current.cells[k]; apply({ players: {}, cells: { [k]: { s: old?.s ?? null, p: old?.p ?? null, ...c, t: stamp(old, ref.current.reset) } } }, true) }}
    newGame={() => { LS.set('backup.' + room, ref.current.cells); apply({ players: {}, cells: {}, reset: resetAt(ref.current) }, true) }}
    undo={() => { const b: Record<string, Cell> = LS.get('backup.' + room) ?? {}, cells: Record<string, Cell> = {}; for (const k in b) if (!ref.current.cells[k]) cells[k] = { ...b[k], t: stamp(b[k], ref.current.reset) }; LS.set('backup.' + room, null); apply({ players: {}, cells }, true) }} />
}
function Setup({ doc, onDone }: { doc: Doc; onDone: (s: string, n: string, t: number) => void }) {
  const [slot, setSlot] = useState(''), [name, setName] = useState(''), [tee, setTee] = useState(-1)
  const choose = (s: string, d: string) => { const q = doc.players[s]; setSlot(s); setName(q?.name ?? d); if (q) setTee(q.tee) }
  return <div className="setup"><h1>말라가 골프</h1>
    <h2>1. 누구세요?</h2><div className="row">{SLOTS.map(([s, d]) => <button key={s} className={slot === s ? 'sel' : ''} onClick={() => choose(s, d)}>{doc.players[s]?.name ?? d}{doc.players[s] && <small>참가 중</small>}</button>)}</div>
    {slot && <><h2>2. 표시할 이름</h2><input value={name} maxLength={8} onChange={(e) => setName(e.target.value)} /></>}
    {slot && <><h2>3. 사용할 티</h2><div className="row four">{TEES.map(([n, bg, fg], i) => <button key={n} style={{ background: bg, color: fg }} className={tee === i ? 'sel' : ''} onClick={() => setTee(i)}>{tee === i ? '✓ ' : ''}{n}<small>{[6259, 5935, 5588, 5308][i]}m</small></button>)}</div></>}
    <button className="primary" disabled={!slot || !name.trim() || tee < 0} onClick={() => onDone(slot, name.trim(), tee)}>시작</button>
    <Offline /></div>
}

type Tab = 'hole' | 'course' | 'card'
function Main({ heading, room, doc, me, synced, reset, setCell, newGame, undo }: { heading: number | null; newGame: () => void; undo: () => void; room: string; doc: Doc; me: string; synced: boolean; reset: () => void; setCell: (s: string, n: number, c: Partial<Cell>) => void }) {
  const [tab, setTab] = useState<Tab>('hole'), [n, setN0] = useState<number>(() => LS.get('hole.' + room) ?? 1)
  const [sat, setSat0] = useState<boolean>(LS.get('sat') ?? false), [pins, setPins] = useState<Record<number, P>>(LS.get('pins.' + room) ?? {})
  const [pick, setPick] = useState<P | null>(null), [guideOn, setGuide] = useState(false), [sheet, setSheet] = useState<{ s: string; n: number } | null>(null)
  const [brg, setBrg] = useState(0), [skip, setSkip] = useState(0), [detail, setDetail] = useState(false), [menu, setMenu] = useState(false), [around, setAround] = useState<boolean>(LS.get('around') ?? false)
  // 누군가 새 경기를 시작하면 이 휴대폰도 1번 홀, 핀은 중앙으로
  const z = doc.reset ?? 0
  useEffect(() => { if (z > (LS.get('seen.' + room) ?? 0)) { LS.set('seen.' + room, z); setPins({}); LS.set('pins.' + room, {}); setN0(1); LS.set('hole.' + room, 1); setPick(null); setGuide(false); setSheet(null) } }, [z])
  const gps = useGps(true), q = quality(gps)
  const tee = doc.players[me]?.tee ?? 1, h = holes[n - 1]
  const setN = (x: number, guide = false) => { setN0(x); LS.set('hole.' + room, x); setPick(null); setGuide(guide); setSkip(0) }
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
  const show = (v: number | null | undefined) => (v == null || !isFinite(v) ? '–' : q === 'rough' ? '≈' + Math.round(v / 5) * 5 : String(Math.round(v)))
  const tap = (p: P) => {
    if (tab !== 'hole' || guideOn) return
    setPick(p)
  }
  const setPin = (p: P | null) => { const x = { ...pins }; if (p) x[n] = p; else delete x[n]; setPins(x); LS.set('pins.' + room, x); setPick(null) }
  const ageS = gps.fix ? Math.max(0, Math.round((gps.now - gps.fix.at) / 1000)) : 0
  const status = gps.err === 'denied' ? '위치 꺼짐' : gps.err === 'unavailable' && q !== 'good' && q !== 'rough' ? '위치 없음' : !gps.fix ? '위치 찾는 중…'
    : `GPS ±${Math.round(gps.fix.acc)}m${ageS > 10 ? ` · ${ageS}초 전` : ''}`
  const warn = q === 'bad' ? (ageS > 30 ? '위치 갱신 중' : 'GPS 부정확') : pos && !onCourse ? `코스에서 ${(away / 1000).toFixed(1)}km` : far && tab === 'hole' ? `${n}번 홀 밖` : q === 'rough' ? 'GPS 약함' : ''
  const my = doc.cells[me + '-' + n]
  return (
    <div className="app">
      {tab !== 'card' && <header>
        <button className="nav" onClick={() => setN(((n + 16) % 18) + 1)} aria-label="이전 홀">‹</button>
        <div className={'hd ' + q} role="button" onClick={() => setDetail(!detail)}>
          <div className="info"><b>{n}번 홀</b><span>Par {h.par}</span><span>핸디캡 {h.hcp}</span><span className="len"><i style={{ background: TEES[tee][1] }} />{h.len[tee]}m</span></div>
          {tab === 'hole' && !guideOn && <div className="num"><small>{pin ? '핀까지' : '그린 중앙'}</small><b>{here ? show(dist(here, target)) : '–'}</b><i>m ▾</i></div>}
          {tab === 'hole' && !guideOn && detail && <p><span>앞 <b>{show(gd?.front)}</b></span>{pin && <span>중앙 <b>{show(gd?.center)}</b></span>}<span>뒤 <b>{show(gd?.back)}</b></span></p>}
        </div>
        <button className="nav" onClick={() => setN((n % 18) + 1)} aria-label="다음 홀">›</button>
      </header>}
      {tab === 'hole' && guideOn && <section className="guide">
        {(() => { const a = here ?? holes[(n + 16) % 18].gc, b = bearing(a, teeP); return <>
          <span className="arw" style={{ transform: `rotate(${b - (heading ?? brg)}deg)` }}>↑</span>
          <div><b>{n}번 티까지 {Math.round(dist(a, teeP))}m</b><small>{here ? '' : '이전 그린에서 '}{compass(b)}쪽 · {guide?.path ? `길로 약 ${Math.round(guide.len! / 10) * 10}m` : '직선거리'}{heading === null && ' · 화살표는 지도 기준'}</small></div></> })()}
        <button onClick={() => setGuide(false)}>도착</button>
      </section>}
      {tab !== 'card' && gps.err === 'denied' && <div className="denied">위치 권한을 켜 주세요<small>아이폰: 설정 › 개인정보 보호 › 위치 서비스 › Safari<br/>안드로이드: 주소창 왼쪽 아이콘 › 권한</small><button onClick={() => location.reload()}>다시 시도</button></div>}
      {tab !== 'card' && rec && rec !== n && skip !== rec && <div className="rec"><span><b>{rec}번 홀</b>인가요?</span><button onClick={() => setN(rec)}>이동</button><button className="x" onClick={() => setSkip(rec)}>아니요</button></div>}
      <main className={tab === 'card' ? 'hide' : ''}>
        <MapView heading={heading} mode={tab === 'course' ? 'course' : 'hole'} visible={tab !== 'card'} hole={n} tee={tee} sat={sat} around={around} me={pos} acc={gps.fix?.acc ?? 0} target={target} pinSet={!!pin} pick={pick} guide={guide} nextTee={nextTee(nx, tee)} onTap={tap} onHole={(x) => { setN(x); setTab('hole') }} onBearing={setBrg} />
        {(warn || q !== 'good' || gps.err === 'denied') && <div className={'status ' + q} onClick={gps.retry}>{warn ? <b>{warn}</b> : null}<span>{status}</span></div>}
        {tab === 'hole' && !guideOn && !pick && <button className={'around' + (around ? ' on' : '')} aria-pressed={around} onClick={() => { setAround(!around); LS.set('around', !around) }}>옆 홀</button>}
        {tab === 'hole' && pick && <div className="tip two"><span>{here ? <>나 → 지점 <b>{show(dist(here, pick))}m</b></> : '내 위치 없음'}</span><span>지점 → {pin ? '핀' : '중앙'} <b>{Math.round(dist(pick, target))}m</b></span>{inside(pick, h.green) && <button onClick={() => setPin(pin ? null : pick)}>{pin ? '핀 지우기' : '핀으로'}</button>}<button aria-label="닫기" onClick={() => setPick(null)}>✕</button></div>}
      </main>
      {tab === 'card' && <Card doc={doc} me={me} synced={synced} reset={reset} newGame={newGame} undo={undo} room={room} onCell={(s, x) => setSheet({ s, n: x })} />}
      {tab === 'hole' ? <button className="fab left" onClick={() => setMenu(true)}>메뉴</button> : <button className="fab left" onClick={() => setTab('hole')}>‹ 홀 지도</button>}
      {tab === 'hole' && <button className="fab right score" onClick={() => setSheet({ s: me, n })}>{my?.s != null ? <>스코어 <b>{my.s}</b></> : '스코어'}</button>}
      {menu && <div className="shade" onClick={() => setMenu(false)}><div className="sheet menu" onClick={() => setMenu(false)}>
        <button onClick={() => setTab('course')}>전체 코스</button><button onClick={() => setTab('card')}>스코어카드</button><button onClick={() => { setSat0(!sat); LS.set('sat', !sat) }}>{sat ? '단순 지도로 보기' : '위성사진으로 보기'}</button><button className="link">닫기</button>
      </div></div>}
      {sheet && <Sheet doc={doc} sel={sheet} setSel={setSheet} setCell={setCell} onNext={tab === 'hole' && sheet.n === n && n < 18 ? () => { setSheet(null); setN(n + 1, true) } : null} />}
    </div>)
}

function Sheet({ doc, sel, setSel, setCell, onNext }: { doc: Doc; sel: { s: string; n: number }; setSel: (s: { s: string; n: number } | null) => void; setCell: (s: string, n: number, c: Partial<Cell>) => void; onNext: (() => void) | null }) {
  const h = holes[sel.n - 1], c = doc.cells[sel.s + '-' + sel.n]
  const set = (x: Partial<Cell>) => setCell(sel.s, sel.n, x)
  const bump = (d: number) => set({ s: c?.s == null ? h.par : Math.max(1, Math.min(20, c.s + d)) })
  const [putt, setPutt] = useState(false)
  const quick = ([[-1, '버디'], [0, '파'], [1, '보기'], [2, '더블']] as const).filter(([d]) => h.par + d > 0)
  return <div className="shade" onClick={() => setSel(null)}><div className="sheet" onClick={(e) => e.stopPropagation()}><button className="close" aria-label="닫기" onClick={() => setSel(null)}>✕</button>
    <div className="sh"><b>{doc.players[sel.s]?.name ?? SLOTS.find(([x]) => x === sel.s)![1]}</b> · {sel.n}번 홀 Par {h.par}</div>
    <div className="big"><button aria-label="타수 빼기" onClick={() => bump(-1)}>−</button><div className={c?.s == null ? 'empty' : ''}>{c?.s ?? h.par}<small>{c?.s != null ? rel(c.s - h.par) : '미입력'}</small></div><button aria-label="타수 더하기" onClick={() => bump(1)}>＋</button></div>
    <div className="quick">{quick.map(([d, l]) => <button key={l} className={c?.s === h.par + d ? 'on' : ''} onClick={() => set({ s: h.par + d })}>{l}<b>{h.par + d}</b></button>)}</div>
    {putt || c?.p != null ? <div className="putt"><span>퍼팅</span>{[0, 1, 2, 3, 4].map((x) => <button key={x} className={c?.p === x ? 'on' : ''} onClick={() => set({ p: c?.p === x ? null : x })}>{x}</button>)}</div> : <button className="link" onClick={() => setPutt(true)}>퍼팅도 기록</button>}
    <div className="end">{onNext ? <button className="primary" onClick={onNext}>다음 홀로</button> : <button className="primary" onClick={() => setSel(null)}>완료</button>}</div>
    {c?.s != null && <button className="link" onClick={() => set({ s: null, p: null })}>지우기</button>}
  </div></div>
}

function Card({ doc, me, synced, reset, room, onCell, newGame, undo }: { newGame: () => void; undo: () => void; doc: Doc; me: string; synced: boolean; reset: () => void; room: string; onCell: (s: string, n: number) => void }) {
  const [msg, setMsg] = useState(''), [ask, setAsk] = useState(false)
  const has = Object.values(doc.cells).some((c) => c.s != null || c.p != null), backup = Object.keys(LS.get('backup.' + room) ?? {}).length > 0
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
    <div className={'sync ' + (synced ? 'ok' : '')}>{synced ? '● 동기화됨' : '● 연결 대기 (저장됨)'}<button onClick={share}>링크 공유</button></div>{msg && <div className="sync">{msg}</div>}
    <Offline />
    <table><thead><tr><th>홀</th><td>Par</td>{SLOTS.map(([s, d]) => { const x = sum(s, 0, 18); return <td key={s} className={s === me ? 'mine' : ''}>{doc.players[s]?.name ?? d}<b>{x.c ? rel(x.r) : '–'}</b></td> })}</tr></thead>
      <tbody>{rows(0, 9)}{row('전반', 0, 9, 35)}{rows(9, 18)}{row('후반', 9, 18, 37)}{row('합계', 0, 18, 72)}</tbody></table>
    <button className="plain" onClick={reset}>이름 · 티 바꾸기</button>
    <button className="plain" disabled={!has} onClick={() => setAsk(true)}>새 경기 시작</button>
    {backup && <button className="plain" onClick={undo}>지운 점수 되살리기</button>}
    {ask && <div className="shade" onClick={() => setAsk(false)}><div className="sheet ask" onClick={(e) => e.stopPropagation()}><h2>점수를 모두 지울까요?</h2><p>세 사람 점수가 모든 휴대폰에서 지워집니다.</p><button onClick={() => setAsk(false)}>취소</button><button className="danger" onClick={() => { setAsk(false); newGame() }}>모두 지우고 시작</button></div></div>}
  </div>
}
