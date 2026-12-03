// OSM 원본(data/osm.json) + 구장 스코어카드 -> src/course.json
import fs from 'fs';
const osm=JSON.parse(fs.readFileSync('data/osm.json'));
// 출처: Parador-Golf-Score-Card.pdf (Old Course), 미터. 티 4종 열 순서 그대로.
const card=`1 447 437 414 404 5 18
2 346 311 282 276 4 13
3 279 260 253 248 4 15
4 406 385 364 336 4 2
5 383 372 353 334 4 5
6 169 149 137 133 3 9
7 374 364 340 333 4 1
8 360 334 323 298 4 14
9 200 184 168 155 3 8
10 364 352 340 328 4 11
11 205 194 179 164 3 6
12 497 482 444 420 5 7
13 172 144 136 129 3 12
14 476 454 432 401 5 10
15 390 371 348 332 4 4
16 449 438 417 397 5 17
17 331 311 290 277 4 16
18 411 393 368 343 4 3`.split('\n').map(l=>l.split(' ').map(Number));
const R=6371008.8,K=Math.PI/180,LAT=36.654,kx=R*K*Math.cos(LAT*K),ky=R*K;
const xy=([a,b])=>[a*kx,b*ky],D=(a,b)=>{const p=xy(a),q=xy(b);return Math.hypot(p[0]-q[0],p[1]-q[1])};
const E=osm.elements.filter(e=>e.type==='way'&&e.geometry).map(e=>({id:e.id,t:e.tags||{},c:e.geometry.map(g=>[g.lon,g.lat])}));
const rels=osm.elements.filter(e=>e.type==='relation'&&e.tags?.golf);console.log('relations',rels.map(r=>[r.id,r.tags.golf,r.members.length].join()));
const cen=c=>{let A=0,x=0,y=0;const o=c[0];for(let i=0;i<c.length-1;i++){const p=[(c[i][0]-o[0])*kx,(c[i][1]-o[1])*ky],q=[(c[i+1][0]-o[0])*kx,(c[i+1][1]-o[1])*ky],w=p[0]*q[1]-q[0]*p[1];A+=w;x+=(p[0]+q[0])*w;y+=(p[1]+q[1])*w}return [o[0]+x/(3*A)/kx,o[1]+y/(3*A)/ky]};
const inside=(p,c)=>{let r=false;for(let i=0,j=c.length-1;i<c.length;j=i++)if((c[i][1]>p[1])!==(c[j][1]>p[1])&&p[0]<(c[j][0]-c[i][0])*(p[1]-c[i][1])/(c[j][1]-c[i][1])+c[i][0])r=!r;return r};
const segD=(p,a,b)=>{const P=xy(p),A=xy(a),B=xy(b),d=[B[0]-A[0],B[1]-A[1]];let t=((P[0]-A[0])*d[0]+(P[1]-A[1])*d[1])/(d[0]**2+d[1]**2||1);t=Math.max(0,Math.min(1,t));return Math.hypot(P[0]-A[0]-t*d[0],P[1]-A[1]-t*d[1])};
const lineD=(p,l)=>Math.min(...l.slice(1).map((b,i)=>segD(p,l[i],b)));
const ofType=g=>E.filter(e=>e.t.golf===g&&e.c.length>3);
const greens=ofType('green'),tees=ofType('tee');
const pins=osm.elements.filter(e=>e.type==='node'&&e.tags?.golf==='pin').map(e=>[e.lon,e.lat]);
const holes=[];const errs=[];
const lines=E.filter(e=>e.t.golf==='hole'&&/^\d+$/.test(e.t.ref||''));
for(const r of card){const n=r[0],h=lines.filter(l=>+l.t.ref===n);if(h.length!==1)errs.push('dup '+n);const L=h[0].c;
 const end=L.at(-1),g=greens.filter(x=>inside(end,x.c)).sort((a,b)=>b.c.length-a.c.length);
 const len=L.slice(1).reduce((s,p,i)=>s+D(L[i],p),0);
 if(+h[0].t.par!==r[5]||+h[0].t.handicap!==r[6])errs.push('par/hcp '+n);
 if(!g.length){errs.push('nogreen '+n);continue}
 const G=g[0];const gc=cen(G.c);
 // 이 홀의 선 시작부 160m 안, 선에서 30m 안에 있고 다른 홀 시작부보다 가까운 티
 const mine=tees.map(t=>({id:t.id,c:t.c,ce:cen(t.c)})).filter(t=>lineD(t.ce,L)<30&&D(t.ce,L[0])<160&&!lines.some(o=>o!==h[0]&&lineD(t.ce,o.c)<lineD(t.ce,L)));
 const ts=mine.map(t=>({c:t.ce,len:Math.round(L.length>2?D(t.ce,L[1])+L.slice(2).reduce((s,p,i)=>s+D(L[i+1],p),0):D(t.ce,gc)),id:t.id})).sort((a,b)=>b.len-a.len);
 console.log(n,'card',r.slice(1,5).join('/'),'osm',len.toFixed(0),'diff',(len-r[1]).toFixed(0),'green',G.id,'depth n='+g.length,'pinIn',pins.filter(p=>inside(p,G.c)).length,'tees',ts.map(t=>t.len).join('/'),'startInTee',tees.some(t=>inside(L[0],t.c)));
 holes.push({n,par:r[5],hcp:r[6],len:r.slice(1,5),line:L,green:G.c,gc,tees:ts,osm:h[0].id});}
const F=(g,e)=>({type:'Feature',properties:{k:g},geometry:{type:'Polygon',coordinates:[e.c]}});
const features=['fairway','bunker','water_hazard','green','tee','lateral_water_hazard'].flatMap(g=>ofType(g).map(e=>F(g,e)));
const paths=E.filter(e=>['cartpath','path'].includes(e.t.golf)).map(e=>({k:e.t.golf,c:e.c}));
const hotel=E.find(e=>e.id===798479293);
console.log('errs',errs,'others',E.filter(e=>!['bunker','tee','fairway','green','cartpath','path','hole'].includes(e.t.golf)).map(e=>e.id+':'+(e.t.golf||e.t.tourism)+':'+(e.t.name||'')).join(' | '));
console.log('zero water',holes.length,'totals',[0,1,2,3].map(i=>holes.reduce((s,h)=>s+h.len[i],0)),'par',holes.reduce((s,h)=>s+h.par,0),'hcp unique',new Set(holes.map(h=>h.hcp)).size);
for(let i=0;i<17;i++)console.log(`${i+1}->${i+2}`,D(holes[i].gc,holes[i+1].tees[0]?.c||holes[i+1].line[0]).toFixed(0));
fs.writeFileSync('src/course.json',JSON.stringify({holes,features:{type:'FeatureCollection',features},paths,hotel:cen(hotel.c)}));
