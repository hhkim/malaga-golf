// PNOA 정사영상 (CC BY 4.0 scne.es) 코스 범위만 저장. z15-18
import fs from 'fs';
const B=[-4.4790,36.6475,-4.4645,36.6610];const px=(l,z)=>Math.floor((l+180)/360*2**z),py=(l,z)=>{const r=l*Math.PI/180;return Math.floor((1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*2**z)};
let n=0,s=0;for(let z=15;z<=18;z++)for(let x=px(B[0],z);x<=px(B[2],z);x++)for(let y=py(B[3],z);y<=py(B[1],z);y++){const f=`public/tiles/${z}/${x}/${y}.jpg`;if(fs.existsSync(f))continue;fs.mkdirSync(`public/tiles/${z}/${x}`,{recursive:true});
const r=await fetch(`https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`);if(!r.ok){console.log('fail',z,x,y,r.status);continue}
const b=Buffer.from(await r.arrayBuffer());fs.writeFileSync(f,b);n++;s+=b.length;await new Promise(r=>setTimeout(r,60))}console.log(n,s)
