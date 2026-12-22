// Finds every place where two tracks touch without being the same track, and which tracks conflict there.
import {readFileSync,writeFileSync} from 'node:fs';
const f=process.argv[2]+'net.json',d=JSON.parse(readFileSync(f));delete d.zones;const {Net}=await import('/home/claude/site/public/js/net.js');const net=new Net(d);
const N=d.shapes.length,STEP=5,H=net.shapes.map(()=>null),cells=new Map(),pts=[];const h={k:0};
for(let i=0;i<N;i++){const s=net.shape(i);h.k=0;for(let q=0;q<=s.len;q+=STEP){net.at(s,q,h);const o={i,q,x:h.x-h.dz*h.w,z:h.z+h.dx*h.w,y:h.raw,dx:h.dx,dz:h.dz};
  const c=Math.floor(o.x/8)*200003+Math.floor(o.z/8);o.c=c;pts.push(o);(cells.get(c)||cells.set(c,[]).get(c)).push(o)}}
// representatives: one point per lane and spot
const rep=new Map();for(const o of pts){const k=Math.round(o.x/2.5)+','+Math.round(o.z/2.5)+','+Math.round(Math.atan2(o.dz,o.dx)*6)+','+Math.round(o.y/3);if(!rep.has(k))rep.set(k,o)}
const rc=new Map();for(const o of rep.values())(rc.get(o.c)||rc.set(o.c,[]).get(o.c)).push(o);const NB=[-1,0,1].flatMap(a=>[-1,0,1].map(b=>a*200003+b));
const hot=[];const conflict=(o,e)=>{if(Math.abs(o.y-e.y)>3.7)return false;const rx=e.x-o.x,rz=e.z-o.z,al=Math.abs(rx*o.dx+rz*o.dz),la=Math.abs(rz*o.dx-rx*o.dz),dot=o.dx*e.dx+o.dz*e.dz,sin=Math.abs(o.dx*e.dz-o.dz*e.dx);if(al>4+sin*2||la>3+sin*1.2)return false;return !(dot>.985&&la<1)};
for(const o of rep.values()){let c=false;for(const n of NB){for(const e of rc.get(o.c+n)||[])if(e!==o&&conflict(o,e)){c=true;break}if(c)break}if(c)hot.push(o)}
// cluster
const hc=new Map();hot.forEach((o,i)=>{const k=Math.floor(o.x/26)*200003+Math.floor(o.z/26);(hc.get(k)||hc.set(k,[]).get(k)).push(i);o.ck=k});const id=new Int32Array(hot.length).fill(-1);let Z=0;
for(let i=0;i<hot.length;i++){if(id[i]>=0)continue;const st=[i];id[i]=Z;while(st.length){const a=hot[st.pop()];for(const n of NB)for(const j of hc.get(a.ck+n)||[])if(id[j]<0&&Math.hypot(hot[j].x-a.x,hot[j].z-a.z)<24&&Math.abs(hot[j].y-a.y)<6){id[j]=Z;st.push(j)}}Z++}
hot.forEach((o,i)=>o.zone=id[i]);
// interval of each shape in each zone
const zc=new Map();for(const o of hot)(zc.get(o.c)||zc.set(o.c,[]).get(o.c)).push(o);const iv=Array.from({length:Z},()=>new Map());
for(const o of pts){for(const n of NB)for(const e of zc.get(o.c+n)||[])if(Math.abs(e.y-o.y)<4&&Math.hypot(e.x-o.x,e.z-o.z)<5){const m=iv[e.zone],r=m.get(o.i);if(!r)m.set(o.i,[o.q,o.q]);else{if(o.q-r[1]<120){r[1]=Math.max(r[1],o.q)}}}}
// within a zone, shapes on the same lane form a class; list which classes conflict
const per=Array.from({length:N},()=>[]),pairs=[];let kept=0,big=0;
for(let z=0;z<Z;z++){const m=[...iv[z]];const P=m.map(([i,[a,b]])=>{const s=net.shape(i),l=[];h.k=0;for(let q=a;q<=b;q+=STEP){net.at(s,q,h);l.push({x:h.x-h.dz*h.w,z:h.z+h.dx*h.w,y:h.raw,dx:h.dx,dz:h.dz})}return l});
  const cls=[],of=[];for(let k=0;k<m.length;k++){let c=cls.findIndex(j=>{const A=P[j],B=P[k];const near=(X,Y)=>X.every(p=>Y.some(q=>{const rx=q.x-p.x,rz=q.z-p.z;return Math.abs(rx*p.dx+rz*p.dz)<=4&&Math.abs(rz*p.dx-rx*p.dz)<1.1&&p.dx*q.dx+p.dz*q.dz>.97}));return Math.abs(A.length-B.length)<4&&near(A,B)});if(c<0){c=cls.length;cls.push(k)}of.push(c)}
  const bad=[];for(let a=0;a<cls.length;a++)for(let b=a+1;b<cls.length;b++)if(P[cls[a]].some(p=>P[cls[b]].some(q=>conflict(p,q))))bad.push(a,b);if(!bad.length){pairs.push([]);continue}kept++;pairs.push(bad);m.forEach(([i,[a,b]],k)=>{per[i].push([z,of[k],Math.round(a)-2,Math.round(b)+2]);big=Math.max(big,b-a)})}
for(const l of per)l.sort((a,b)=>a[2]-b[2]);d.zones={at:per.map(l=>l.flat()),bad:pairs};writeFileSync(f,JSON.stringify(d));
const lens=per.flat().map(p=>p[3]-p[2]).sort((a,b)=>a-b);console.log('zones',kept,'of',Z,'longest',Math.round(big),'median',lens[lens.length>>1],'90%',lens[Math.floor(lens.length*.9)],'KB',Math.round(JSON.stringify(d.zones).length/1024));
const L=[];iv.forEach((m,z)=>{for(const [i,[a,b]] of m)if(b-a>400&&pairs[z].length){const q={k:0};net.at(net.shape(i),(a+b)/2,q);L.push([Math.round(b-a),d.shapes[i][0],Math.round(q.x),Math.round(q.z)].join(' '))}});console.log([...new Set(L)].sort((a,b)=>parseInt(b)-parseInt(a)).slice(0,12).join('\n'));
