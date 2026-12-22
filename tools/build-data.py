import json,math,collections,sys
import numpy as np
from shapely.geometry import shape as shp,Polygon,LineString,Point,MultiPolygon,box
from shapely.ops import unary_union
from shapely import prepared
G='/home/claude/gtfs/j/gtfs_json/'; OUT=sys.argv[1]
LAT0,LON0=40.73,-73.94; KX=111320*math.cos(math.radians(LAT0)); KY=110950
P=lambda lon,lat:((float(lon)-LON0)*KX,-(float(lat)-LAT0)*KY)
L=lambda f:json.load(open(G+f+'.json'))
routes={r['route_id']:[r['route_color'] or '7C858C',r['route_text_color'] or 'FFFFFF',r['route_long_name']] for r in L('subway/routes')}
S0=L('subway/stops'); ST={s['stop_id']:s for s in S0 if s['location_type']=='1'}
info={s['GTFS Stop ID']:s for s in json.load(open('/home/claude/np/x/mta-subway-stations-1.0.0/package/stations.json'))}
print('missing structure',[ (k,v['stop_name']) for k,v in ST.items() if k not in info])
trips=L('subway/trips'); times=collections.defaultdict(list)
sec=lambda t:(lambda a:int(a[0])*3600+int(a[1])*60+int(a[2]))(t.split(':'))
for t in L('subway/stop_times'): times[t['trip_id']].append((int(t['stop_sequence']),t['stop_id'][:-1],sec(t['arrival_time']),sec(t['departure_time'])))
shapes=collections.defaultdict(list)
for p in L('subway/shapes'): shapes[p['shape_id']].append((int(p['shape_pt_sequence']),*P(p['shape_pt_lon'],p['shape_pt_lat'])))
for k in shapes: shapes[k]=np.array([q[1:] for q in sorted(shapes[k])])
used=collections.Counter(); bad=0; T=[]
bypat=collections.defaultdict(list)
for t in trips:
    st=sorted(times[t['trip_id']])
    sid=t['shape_id']
    if sid not in shapes: bad+=1; sid=None
    T.append((t,st,sid)); bypat[(t['route_id'],t['direction_id'],tuple(s[1] for s in st))].append(sid)
print('trips',len(T),'no shape',bad,'patterns',len(bypat),'dwell',collections.Counter(b[3]-b[2] for t in T for b in t[1]).most_common(5))
# land
boro=json.load(open('/tmp/boro.json')); land=[]
def proj(g):
    def ring(r): return [P(*c[:2]) for c in r]
    polys=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
    return unary_union([Polygon(ring(p[0]),[ring(h) for h in p[1:]]).buffer(0) for p in polys])
nyc=unary_union([proj(f['geometry']) for f in boro['features']])
nyc=unary_union([p for p in nyc.geoms if p.area>8000]).simplify(6).buffer(0)
nta=json.load(open('/tmp/n1'))
parks=unary_union([proj(f['geometry']) for f in nta['features'] if f['properties']['NTAName'].startswith('park-cem')])
extra=[f['properties']['NTAName'] for f in nta['features'] if any(w in f['properties']['NTAName'].lower() for w in('airport','rikers'))]; print('special',extra)
air=unary_union([proj(f['geometry']) for f in nta['features'] if f['properties']['NTAName'] in extra]) if extra else Polygon()
parks=parks.intersection(nyc).simplify(8).buffer(0)
print('park polys',len(getattr(parks,'geoms',[parks])),'km2',parks.area/1e6)
for n,la,lo in(('Central Pk',40.782,-73.966),('Prospect',40.661,-73.970),('Flushing Mdws',40.746,-73.845),('JFK',40.644,-73.785),('LGA',40.776,-73.873),('Bryant',40.7536,-73.9832)):
    q=Point(P(lo,la)); print(n,parks.contains(q),nyc.contains(q))
# neighbours (NJ, Nassau, Westchester)
top=json.load(open('/home/claude/np/x/us-atlas-3.0.1/package/counties-10m.json')); sc,tr=top['transform']['scale'],top['transform']['translate']
arcs=[]
for a in top['arcs']:
    x=y=0;r=[]
    for d in a: x+=d[0];y+=d[1];r.append((x*sc[0]+tr[0],y*sc[1]+tr[1]))
    arcs.append(r)
def ring(ix):
    o=[]
    for i in ix:
        a=arcs[i] if i>=0 else arcs[~i][::-1]; o+=a if not o else a[1:]
    return [P(*c) for c in o]
nb=[]
for g in top['objects']['counties']['geometries']:
    if g['id'] in('34003','34017','34013','34039','34023','34025','34031','36059','36119'):
        for p in (g['arcs'] if g['type']=='MultiPolygon' else [g['arcs']]): nb.append(Polygon(ring(p[0])).buffer(0))
B=box(-36000,-26000,30000,30000)
nbr=unary_union(nb).intersection(B).difference(nyc.buffer(60))
# keep a Hudson/ Kill gap
nbr=nbr.buffer(-120).buffer(80).simplify(25)
def polys(g,minA):
    o=[]
    for p in getattr(g,'geoms',[g]):
        if p.is_empty or p.area<minA: continue
        o.append([[round(v) for c in list(r.coords)[:-1] for v in c] for r in [p.exterior]+[h for h in p.interiors if Polygon(h).area>minA]])
    return o
# ---------- track
fam={}
for f in('123','456','7','ACE','BDFM','G','JZ','L','NQRW'):
    for c in f: fam[c]=f
famof=lambda r:fam.get(r[0],r) if r not in('GS','FS','H','SI') else r
famst=collections.defaultdict(set)
for (r,d,stops) in bypat: famst[famof(r)].update(stops)
CNT=collections.Counter(s for l in bypat.values() for s in l if s)
usedS=sorted(CNT); route_of={}
for (r,d,stops),l in bypat.items():
    for s in l:
        if s: route_of[s]=r[0] if r not in('GS','FS','H','SI') else r
def resample(a,mx=30):
    a=np.array(LineString(a).simplify(.35).coords); o=[a[0]]
    for p,q in zip(a[:-1],a[1:]):
        n=max(1,math.ceil(np.hypot(*(q-p))/mx)); o+= [p+(q-p)*k/n for k in range(1,n+1)]
    return np.array(o)
pts={s:resample(shapes[s]) for s in usedS}
HALF={'GS':35,'FS':22,'H':40,'SI':48,'G':48,'7':88}
def extend(s):  # track under a train standing at the last stop, half of which is past the stop itself
    a=pts[s]; r=route_of[s]; n=HALF.get(r,80 if r in '123456' else 94 if r in 'ADNQBFE' else 76)+5
    def go(p,q):  # q -> p direction, looking back 25 m for a steady heading
        d=p-q; return d/max(np.hypot(*d),1e-6)
    ls=LineString(a); L0=ls.length; h=np.array(ls.interpolate(25).coords[0]); t=np.array(ls.interpolate(L0-25).coords[0]); u,v=go(a[0],h),go(a[-1],t)
    return np.vstack([[a[0]+u*k for k in (n,n*.66,n*.33)],a,[a[-1]+v*k for k in (n*.33,n*.66,n)]])
for s in usedS: pts[s]=extend(s)
# Lines that never share a track but run under the same street are laid side by side instead of on top of one another
SHARE=[set('123456'),set('ACEBD')|{'H'},set('EFMR'),set('BDFM'),set('FG'),set('MJZ'),set('BDNQRW')]
share=lambda a,b: a==b or any(a in g and b in g for g in SHARE)
ORDER=['1','2','3','4','5','6','7','N','Q','R','W','B','D','F','M','A','C','E','J','Z','L','G','GS','FS','H','SI']; GAP=16.5; fixed=[]; movedm=collections.Counter()
def tang(a): t=np.gradient(a,axis=0); return t/np.maximum(np.hypot(*t.T),1e-6)[:,None]
def blur(v,c,rad):
    I=np.r_[0,np.cumsum((v[1:]+v[:-1])/2*np.diff(c))]; f=lambda x:np.interp(x,c,I); lo=np.maximum(c-rad,0);hi=np.minimum(c+rad,c[-1]); return (f(hi)-f(lo))/np.maximum(hi-lo,.01)
from scipy.spatial import cKDTree
for rt in ORDER:
    mine=[s for s in usedS if route_of[s]==rt]; other=[s for s in fixed if not share(route_of[s],rt)]; fixed+=mine
    if not other or not mine: continue
    O=np.vstack([pts[s] for s in other]);Tt=np.vstack([tang(pts[s]) for s in other]); tree=cKDTree(O)
    for s in mine:
        # dense enough that the nearest point is a fair measure of sideways distance
        a=pts[s]; t0=tang(a); t=t0*np.where(t0[:,0]*.8+t0[:,1]*.6>=0,1,-1)[:,None]; c=np.r_[0,np.cumsum(np.hypot(*np.diff(a,axis=0).T))]; dl=np.full(len(a),np.nan)
        for i,l in enumerate(tree.query_ball_point(a,34)):
            best=None
            for j in l:
                if abs(t[i]@Tt[j])<.86: continue
                v=a[i]-O[j]; lat=v@np.array([-Tt[j][1],Tt[j][0]]); al=abs(v@Tt[j])
                if al<20 and abs(lat)<GAP-.5 and (best is None or abs(lat)<abs(best[0])): best=(lat,j)
            if best:
                n=np.array([-Tt[best[1]][1],Tt[best[1]][0]]); me=np.array([-t[i][1],t[i][0]]); dl[i]=best[0]*(1 if n@me>0 else -1)
        ok=~np.isnan(dl)
        if not ok.any(): continue
        sh=np.zeros(len(a)); i=0
        while i<len(a):
            if not ok[i]: i+=1; continue
            j=i
            while j+1<len(a) and (ok[j+1] or (c[min(j+4,len(a)-1)]-c[j]<140 and ok[j+1:j+5].any())): j+=1
            seg_=dl[i:j+1]; g=seg_[~np.isnan(seg_)]
            if c[j]-c[i]>25:
                sg=lambda v: 1 if v>=-2 else -1; s0,s1=sg(g[:max(1,len(g)//5)].mean()),sg(g[-max(1,len(g)//5):].mean())
                for k in range(i,j+1):
                    side=s0 if k<(i+j)/2 else s1; q=dl[k] if ok[k] else 0; sh[k]=side*GAP-q if ok[k] else sh[k-1]
                a0=max(0,np.searchsorted(c,c[i]-45)); b0=min(len(a),np.searchsorted(c,c[j]+45)); 
                for k in range(a0,i): sh[k]=sh[i]
                for k in range(j+1,b0): sh[k]=sh[j]
            i=j+1
        sh=blur(blur(sh,c,40),c,30)
        if np.abs(sh).max()>1: pts[s]=a+np.c_[-t[:,1],t[:,0]]*sh[:,None]; movedm[rt]+=1
print('shifted sideways',dict(movedm))
cum={s:np.r_[0,np.cumsum(np.hypot(*np.diff(pts[s],axis=0).T))] for s in usedS}
print('used shapes',len(usedS),'pts',sum(map(len,pts.values())))
H={'Elevated':9.5,'Viaduct':10,'Embankment':5,'Open Cut':0,'At Grade':0,'Subway':-14}
HX={'F20':24,'F21':14,'116':17}
sx={k:P(v['stop_lon'],v['stop_lat']) for k,v in ST.items()}
MB=P(-73.9907,40.7075); WB=P(-73.9725,40.7136)
prn=prepared.prep(nyc)
elev={}
def smooth(v,c,r):
    # box blur in distance space
    o=np.empty_like(v); I=np.r_[0,np.cumsum((v[1:]+v[:-1])/2*np.diff(c))]
    f=lambda x:np.interp(x,c,I); lo=np.maximum(c-r,0); hi=np.minimum(c+r,c[-1]); return (f(hi)-f(lo))/np.maximum(hi-lo,.01)
for s in usedS:
    a=pts[s];c=cum[s];ls=LineString(a);kn=[]
    for k in famst[famof(route_of[s])]:
        q=Point(sx[k])
        if ls.distance(q)<45:
            h=HX.get(k,H.get(info.get(k,{}).get('Structure'),0)); kn.append((ls.project(q),h))
    kn.sort(); z=np.zeros(len(a))
    if kn:
        kx=[];kh=[]
        for (d,h),(d2,h2) in zip(kn,kn[1:]+[None and 0 or (c[-1]+1,kn[-1][1])]):
            m=(d+d2)/2; kx+=[d,m-1e-3]; kh+=[h,h]
        z=np.interp(c,kx,kh); z=smooth(z,c,130)
    for m in(MB,WB):
        dd=np.hypot(*(a-m).T); 
        if dd.min()<160:
            m0=c[dd.argmin()]; u=np.clip((1150-np.abs(c-m0))/750,0,1); k=u*u*(3-2*u); z=np.where(z>0,np.maximum(z,38*k),z+(38-z)*k)
    z[np.abs(z)<.4]=0; elev[s]=z
shapes_i={s:i for i,s in enumerate(usedS)}
# ---------- crossings: no two lines may cross at the same height
def cell0(p,g): return (int(p[0]//g),int(p[1]//g))
RANK={'1':0,'2':0,'3':0,'4':1,'5':1,'6':1,'N':2,'Q':2,'R':2,'W':2,'B':3,'D':3,'F':3,'M':3,'A':4,'C':4,'E':4,'J':5,'Z':5,'GS':5,'FS':5,'H':5,'SI':5,'L':6,'G':7,'7':8}
CLEAR=6.6; seg=collections.defaultdict(list)
for s in usedS:
    a=pts[s]
    for i in range(len(a)-1):
        (x0,y0),(x1,y1)=a[i],a[i+1]
        for cx in range(int(min(x0,x1)//60),int(max(x0,x1)//60)+1):
            for cy in range(int(min(y0,y1)//60),int(max(y0,y1)//60)+1): seg[(cx,cy)].append((s,i))
raw={}
for c,l in seg.items():
    for ia in range(len(l)):
        s,i=l[ia];p,q=pts[s][i],pts[s][i+1];d=q-p;ld=math.hypot(*d)
        for ib in range(ia+1,len(l)):
            t,j=l[ib]
            if t==s: continue
            u,v=pts[t][j],pts[t][j+1];e=v-u;le=math.hypot(*e);cr=d[0]*e[1]-d[1]*e[0]
            if ld*le<1e-6 or abs(cr)/(ld*le)<.12: continue
            w=u-p;a=(w[0]*e[1]-w[1]*e[0])/cr;b=(w[0]*d[1]-w[1]*d[0])/cr
            if -1e-9<=a<=1 and -1e-9<=b<=1: raw[(s,i,t,j)]=(cum[s][i]+a*ld,cum[t][j]+b*le,p+d*a,abs(cr)/(ld*le))
print('raw crossings',len(raw))
tree={s:LineString(pts[s]) for s in usedS}
def shares(s,sa,t,sb):  # do the two run on the same track just before or after? then it is a junction, not a crossing
    for o in (-420,-330,-260,-180,-120,120,180,260,330,420):
        q=tree[s].interpolate(min(max(sa+o,0),cum[s][-1]))
        if tree[t].distance(q)<2.5: return True
    return False
X=[];junc=0;memo={}
for (s,i,t,j),(sa,sb,p,sn) in raw.items():
    k=(s,t,cell0(p,40))
    if k in memo: continue
    memo[k]=1
    if shares(s,sa,t,sb) or shares(t,sb,s,sa): junc+=1; continue
    X.append((s,sa,t,sb,p,sn))
print('crossings between separate lines',len(X),'junctions',junc,'places',len({cell0(x[4],80) for x in X}))
hz=lambda s,q:float(np.interp(q,cum[s],elev[s]))
bad0=[x for x in X if abs(hz(x[0],x[1])-hz(x[2],x[3]))<5.5]; print('at the same height before',len(bad0),'at',len({cell0(x[4],80) for x in bad0}),'places')
def cone(s,q,h,flat,sign):  # push the track at s down (or up) to h near q, easing back along a ramp
    dd=np.maximum(np.abs(cum[s]-q)-flat,0)*.05; k=h+sign*-1*dd if sign>0 else h+dd; z=elev[s]; n=np.maximum(z,k) if sign>0 else np.minimum(z,k); ch=np.abs(n-z).max(); elev[s]=n; return ch
def sharing(s,q,p,t):  # every shape on the same track here
    o=[]; i=min(max(np.searchsorted(cum[s],q),1),len(pts[s])-1); d=pts[s][i]-pts[s][i-1]; d/=np.hypot(*d)
    for (r,k) in {z for a in(-1,0,1) for b in(-1,0,1) for z in seg.get((int(p[0]//60)+a,int(p[1]//60)+b),())}:
        e=pts[r][k+1]-pts[r][k];le=np.hypot(*e)
        if le<1e-6 or abs(e@d)/le<.9925: continue
        u=min(max((p-pts[r][k])@e/le/le,0),1); 
        if np.hypot(*(p-pts[r][k]-e*u))<3: o.append((r,cum[r][k]+u*le))
    b={}
    for r,q2 in o: b.setdefault(r,q2)
    b[s]=q; return list(b.items())
grp=[]; done=set()
for s,sa,t,sb,p,sn in X:
    A=sharing(s,sa,p,t);B=sharing(t,sb,p,s);k=(cell0(p,25),tuple(sorted(x[0] for x in A)),tuple(sorted(x[0] for x in B)))
    if k in done: continue
    done.add(k); done.add((k[0],k[2],k[1])); grp.append((A,B,p,sn))
order0={}; junk=[]; hits=collections.Counter(); _z0={s:elev[s].copy() for s in usedS}; E0={s:(lambda q,s=s:float(np.interp(q,cum[s],_z0[s]))) for s in usedS}
for attempt in (0,1):
    if attempt:  # start again without the junctions the first try found
        if not junk: break
        hits.clear()
        for k in usedS: elev[k]=_z0[k].copy()
    for n in range(40):
        moved=0
        for gi,(A,B,p,sn) in enumerate(grp):
            za=min(hz(*x) for x in A) , max(hz(*x) for x in A); zb=min(hz(*x) for x in B),max(hz(*x) for x in B)
            ma=sum(za)/2; mb=sum(zb)/2
            if gi not in order0:
                ka,kb=[sorted({(RANK.get(route_of[x[0]],5),route_of[x[0]]) for x in S}) for S in (A,B)]
                ea,eb=[sum(E0[x[0]](x[1]) for x in S)/len(S) for S in (A,B)]
                order0[gi]= None if ka==kb else (ea>eb) if abs(ea-eb)>3 else ka<kb
            if order0[gi] is None: continue  # a line crossing its own branch
            up,lo,zu,zl=(A,B,za,zb) if order0[gi] else (B,A,zb,za)
            if zu[0]-zl[1]>=CLEAR-.4: continue
            flat=min(150,16/max(sn,.1)+12); moved+=1; hits[gi]+=1
            if hits[gi]>5: order0[gi]=None; junk.append(gi); 0 and print('  given up as a junction',np.round(p),{route_of[x[0]] for x in A},{route_of[x[0]] for x in B}); continue
            if zu[0]>3:
                for r,q in up: cone(r,q,zl[1]+CLEAR,flat,1)
            else:
                for r,q in lo: cone(r,q,zu[0]-CLEAR,flat,-1)
        if not moved: break
bad1=[x for x in X if abs(hz(x[0],x[1])-hz(x[2],x[3]))<5.5]; print('passes',n+1,'same height after',len(bad1),'lowest',min(z.min() for z in elev.values()),'highest',max(z.max() for z in elev.values()))
_seen=set()
for x in bad1:
    _k=(cell0(x[4],80),route_of[x[0]],route_of[x[2]])
    if _k in _seen: continue
    _seen.add(_k); print('  left',route_of[x[0]],route_of[x[2]],np.round(x[4]),round(hz(x[0],x[1]),1),round(hz(x[2],x[3]),1))
# lanes
def cell(p,g): return (int(p[0]//g),int(p[1]//g))
near=collections.defaultdict(set)
for s in usedS:
    for p,c0 in zip(pts[s],cum[s]): 
        near[cell(p,20)].add(route_of[s])
def rset(p,f):
    x,y=cell(p,20);o=set()
    for i in(-1,0,1):
        for j in(-1,0,1): o|=near.get((x+i,y+j),set())
    return {r for r in o if fam.get(r)==f or f in('NQRW','BDFM') and r in 'NQRWBDFM' or f in('123','456') and r in '123456' or f in('ACE','BDFM','NQRW') and r in 'EFMR'}
BR=False
def local(r,S):
    if r in '16CW': return True
    if r in '23': return bool(S&set('45')) and '1' not in S
    if r in 'BD' and S&set('NQ') and BR: return True
    if r=='R': return True
    if r=='M': return True
    if r=='E': return 'A' in S
    if r=='F': return bool(S&set('BD'))
    return False
lane={}
for s in usedS:
    r=route_of[s]; v=[]
    for p in pts[s]:
        if r not in fam or len(r)>1: v.append(2.2); continue
        BR=-5600<p[0]<-2900 and 500<p[1]<4600; S=rset(p,fam[r]); four=any(local(q,S) for q in S) and any(not local(q,S) for q in S)
        v.append(6.2 if four and local(r,S) else 2.2)
    lane[s]=smooth(np.array(v),cum[s],80)
lids={}
for A,B,p,sn in grp:
    up=max((A,B),key=lambda S:hz(*S[0]))
    if hz(*up[0])<3: b=max(up,key=lambda x:float(np.interp(x[1],cum[x[0]],lane[x[0]]))); lids[cell0(p,30)+(route_of[b[0]],)]=(shapes_i[b[0]],round(b[1]),round(min(150,16/max(sn,.1)+14)))
lids=list(lids.values()); print('covers',len(lids))
# deduped bed: list of runs
cov=collections.defaultdict(list); runs=[]
order=sorted(usedS,key=lambda s:(-lane[s].max(),-cum[s][-1]))
for s in order:
    a=pts[s];z=elev[s];w=lane[s]+2.6; keep=[]
    t=np.gradient(a,axis=0); t/=np.maximum(np.hypot(*t.T),1e-6)[:,None]
    new=[]
    for i,p in enumerate(a):
        x,y=cell(p,20); hit=False
        for dx in(-1,0,1):
            for dy in(-1,0,1):
                for (qx,qy,tx,ty,qz,qw) in cov.get((x+dx,y+dy),()):
                    ex,ey=p[0]-qx,p[1]-qy
                    if abs(ex*ty-ey*tx)<2.2 and abs(ex*tx+ey*ty)<17 and abs(t[i][0]*tx+t[i][1]*ty)>.95 and abs(qz-z[i])<1.5 and qw>=w[i]-.6: hit=True;break
                if hit:break
            if hit:break
        keep.append(not hit)
    for i,p in enumerate(a):
        if keep[i]: cov[cell(p,20)].append((p[0],p[1],t[i][0],t[i][1],z[i],w[i]))
    i=0
    while i<len(a):
        if keep[i]:
            j=i
            while j+1<len(a) and keep[j+1]: j+=1
            i0,j0=max(0,i-1),min(len(a)-1,j+1)
            if cum[s][j0]-cum[s][i0]>25: runs.append((a[i0:j0+1],z[i0:j0+1],w[i0:j0+1]))
            i=j+1
        else: i+=1
print('bed km',sum(np.hypot(*np.diff(r[0],axis=0).T).sum() for r in runs)/1e3,'runs',len(runs),'pts',sum(len(r[0]) for r in runs))
def enc(a,z,w):
    q=np.round(a*10).astype(int); d=np.diff(q,axis=0,prepend=np.zeros((1,2),int))
    return [d.flatten().tolist(),np.round(z*10).astype(int).tolist(),np.round(w*10).astype(int).tolist()]
# RLE for z,w
def rle(l):
    o=[]
    for v in l:
        if o and o[-2]==v:o[-1]+=1
        else:o+=[v,1]
    return o
def E(a,z,w): e=enc(a,z,w); return [e[0],rle(e[1]),rle(e[2])]
sid={k:i for i,k in enumerate(ST)}; stnR=collections.defaultdict(collections.Counter)
shi={s:i for i,s in enumerate(usedS)}
def project(s,stops):
    a=pts[s];c=cum[s];o=[];lo=0
    seg=a[1:]-a[:-1];ln=np.maximum((seg**2).sum(1),1e-9)
    for k in stops:
        q=np.array(sx[k]);u=np.clip(((q-a[:-1])*seg).sum(1)/ln,0,1);pr=a[:-1]+seg*u[:,None];d=np.hypot(*(q-pr).T);ss=c[:-1]+u*np.sqrt(ln)
        ok=ss>=lo-1; d2=np.where(ok,d,1e9); m=d2.min(); i=int(np.argmax(d2<=m+8)) 
        # first local minimum near best
        j=i
        while j+1<len(d2) and d2[j+1]<d2[j]: j+=1
        o.append(max(float(ss[j]),lo)); lo=o[-1]+ (30 if o else 0)
    return o,max(0,0)
allstops=[(k,s) for k,l in bypat.items() for s in {q for q in l if q}]
pat={};patL=[];tv={};tvL=[];svc=collections.defaultdict(list);err=collections.Counter();lost=0
for t,st,s in T:
    r=t['route_id'];stops=tuple(x[1] for x in st)
    if s is None:
        c=[q for q in bypat[(r,t['direction_id'],stops)] if q]
        if not c: 
            c=[q for (rr,d,ss),l in bypat.items() if d==t['direction_id'] and rr[0]==r[0] and set(stops)<=set(ss) for q in l if q]
        if not c: lost+=1; continue
        s=collections.Counter(c).most_common(1)[0][0]
    k=(r,s,stops,t['trip_headsign'])
    if k not in pat:
        d,_=project(s,stops); pat[k]=len(patL); patL.append([r,shi[s],t['trip_headsign'],[sid[x] for x in stops],[round(x) for x in d]])
        for x,dd in zip(stops,d):
            i=np.searchsorted(cum[s],dd);i=min(i,len(pts[s])-1);err[int(np.hypot(*(pts[s][i]-sx[x]))//50)]+=1
    t0=st[0][3]; tm=tuple(b[2]-a[3] for a,b in zip(st,st[1:]))
    if tm not in tv: tv[tm]=len(tvL); tvL.append(list(tm))
    svc[t['service_id']].append([t0,pat[k],tv[tm]])
    for x in stops: stnR[x][r]+=1
print('patterns',len(patL),'timings',len(tvL),'lost',lost,'stop err x50m',sorted(err.items()),{k:len(v) for k,v in svc.items()})
tr2={}
for k,v in svc.items():
    v.sort(); o=[];p=0
    for a,b,c in v: o+=[a-p,b,c];p=a
    tr2[k]=o
cal=[[c['service_id'],''.join(c[d] for d in('sunday','monday','tuesday','wednesday','thursday','friday','saturday')),c['start_date'],c['end_date']] for c in L('subway/calendar')]
exc=[[c['service_id'],c['date'],int(c['exception_type'])] for c in L('subway/calendar_dates')]
hoods=[(proj(f['geometry']),f['properties']['NTAName']) for f in nta['features']]
FIX={'Erasmus':'Flatbush','Battery Park City':'Financial District','DUMBO':'Downtown Brooklyn','Hudson Yards':'Chelsea','Flatbush':'Flatbush','Yorkville':'Yorkville'}
STREET={'Lexington Av':'Lexington Av','Second Av':'2 Av','8th Av - Fulton St':'8 Av','Broadway - 7Av':'7 Av','Broadway':'Broadway','Broadway - Brighton':'Broadway','6th Av - Culver':'6 Av','Lenox - White Plains Rd':'Lenox Av','Clark St':'7 Av','Jamaica':'Nassau St','Queens Blvd':'53 St','14 St - Canarsie':'14 St'}
OUTER={'Broadway - Brighton':'Brighton','6th Av - Culver':'Culver','Nostrand':'Nostrand Av','Sea Beach':'Sea Beach','4th Av':'4 Av','8th Av - Fulton St':'Fulton St','Crosstown':'Crosstown','Eastern Pky':'Eastern Pkwy','West End':'West End','Lexington Av':'Lexington Av','Jamaica':'Jamaica','Lenox - White Plains Rd':'White Plains Rd','Clark St':'Clark St'}
def hood(k):
    q=Point(sx[k]); n=min(hoods,key=lambda h:(h[0].distance(q)+(400 if 'park-cem' in h[1] else 0)))[1].split('-')[0]; return FIX.get(n,n)
cx=collections.defaultdict(list)
for k in ST: cx[info[k]['Complex ID']].append(k)
main={c:max(ks,key=lambda k:len(stnR[k])) for c,ks in cx.items()}
same=collections.defaultdict(list)
for c,k in main.items(): same[ST[k]['stop_name']].append(c)
extra={}
for n,cs in same.items():
    if len(cs)<2: continue
    def lab(c,full):
        k=main[c]; ln=info[k]['Line']; m=info[k]['Borough']=='M'; line=(STREET if m else OUTER).get(ln,ln)+' line'; many=len({info[x]['Line'] for x in cx[c]})>1; return (line if m and not many else hood(k)) if not full else (hood(k)+', '+line)
    l={c:lab(c,0) for c in cs}; cnt=collections.Counter(l.values())
    for c in cs: extra[c]=l[c] if cnt[l[c]]==1 else lab(c,1)
clash=[(n,[extra[c] for c in cs]) for n,cs in same.items() if len(cs)>1 and len({extra[c] for c in cs})<len(cs)]; print('names still alike',clash,'renamed',len(extra)); print({n:[extra[c] for c in same[n]] for n in('Church Av','86 St','125 St','23 St','7 Av','Kings Hwy','Canal St')})
stations=[[k,v['stop_name'],round(sx[k][0]),round(sx[k][1]),HX.get(k,H.get(info.get(k,{}).get('Structure'),0)),info.get(k,{}).get('Complex ID',k),[r for r,n in stnR[k].most_common() if n>8 or len(stnR[k])==1],extra.get(info[k]['Complex ID'],''),info.get(k,{}).get('North Direction Label',''),info.get(k,{}).get('South Direction Label','')] for k,v in ST.items()]
# every station each shape passes, with its distance along it: lets a live train run any stop list, not only a timetabled one
SXY=np.array([sx[k] for k in ST]); passes=[]
for s in usedS:
    a=pts[s];c=cum[s];o=[]
    p0,p1=a[:-1],a[1:];sg=p1-p0;ln=np.maximum((sg**2).sum(1),1e-9)
    for i,q in enumerate(SXY):
        if np.abs(a-q).sum(1).min()>150: continue
        u=np.clip(((q-p0)*sg).sum(1)/ln,0,1);d=np.hypot(*(q-(p0+sg*u[:,None])).T);j=int(d.argmin())
        if d[j]<48: o+= [i,round(float(c[j]+u[j]*math.sqrt(ln[j])))]
    passes.append(o)
# which hours each line serves each station: bits for hours 0-23, for weekday, Saturday, Sunday
serve=collections.defaultdict(lambda:collections.defaultdict(lambda:[collections.Counter(),collections.Counter(),collections.Counter()]))
for t,st,s_ in T:
    r_=t['route_id']; r_=r_[0] if len(r_)>1 and r_.endswith('X') else r_; dy={'Weekday':0,'Saturday':1,'Sunday':2}[t['service_id'].split('_')[0]]
    for x in st: serve[x[1]][r_][dy][(x[3]//3600)%24]+=1
hoursOf=[{r_:[sum(1<<h for h,n in c.items() if n>=2) for c in v] for r_,v in serve[k].items()} for k in ST]
json.dump(dict(passes=passes,hours=hoursOf,origin=[LAT0,LON0,KX,KY],feed=L('subway/feed_info')[0],routes=routes,stations=stations,lids=lids,shapes=[[s]+E(pts[s],elev[s],lane[s]) for s in usedS],patterns=patL,timings=tvL,trips=tr2,cal=cal,exc=exc),open(OUT+'net.json','w'),separators=(',',':'))
# ---------- streets
cells=collections.defaultdict(list);streets=[];tot=0
for b in('bus_m','bus_bx','bus_bk','bus_qns','bus_si','bus_busco'):
    sh=collections.defaultdict(list)
    for p in L(b+'/shapes'): sh[p['shape_id']].append((int(p['shape_pt_sequence']),*P(p['shape_pt_lon'],p['shape_pt_lat'])))
    seen=set()
    for k in sorted(sh,key=lambda k:-len(sh[k])):
        raw=np.array([q[1:] for q in sorted(sh[k])]); key=tuple(np.round(raw[::9]/5).astype(int).flatten())
        if key in seen or len(raw)<2: continue
        seen.add(key)
        a=np.array(LineString(raw).simplify(1.5).coords);o=[a[0]]
        for p,q in zip(a[:-1],a[1:]):
            n=max(1,math.ceil(np.hypot(*(q-p))/20)); o+=[p+(q-p)*i/n for i in range(1,n+1)]
        a=np.array(o); t=np.gradient(a,axis=0); t/=np.maximum(np.hypot(*t.T),1e-6)[:,None]; keep=[]
        for i,p in enumerate(a):
            x,y=cell(p,24);hit=False
            for dx in(-1,0,1):
                for dy in(-1,0,1):
                    for(qx,qy,tx,ty)in cells.get((x+dx,y+dy),()):
                        ex,ey=p[0]-qx,p[1]-qy
                        if abs(ex*ty-ey*tx)<9 and abs(ex*tx+ey*ty)<16 and abs(t[i][0]*tx+t[i][1]*ty)>.9: hit=True;break
                    if hit:break
                if hit:break
            keep.append(not hit)
        for i,p in enumerate(a):
            if keep[i]: cells[cell(p,24)].append((p[0],p[1],t[i][0],t[i][1]))
        i=0
        while i<len(a):
            if keep[i]:
                j=i
                while j+1<len(a) and keep[j+1]: j+=1
                seg=a[max(0,i-1):min(len(a),j+2)]
                if len(seg)>1:
                    l=LineString(seg)
                    if l.length>40 and nyc.intersects(l):
                        l=l.simplify(1.2);q=np.round(np.array(l.coords)).astype(int);tot+=l.length
                        streets.append(np.diff(q,axis=0,prepend=np.zeros((1,2),int)).flatten().tolist())
                i=j+1
            else:i+=1
print('streets',len(streets),'km',tot/1e3,'pts',sum(len(s)//2 for s in streets))
bl=json.load(open('/tmp/b.json'));bo=[]
for b in bl:
    q=[P(*c) for c in b['polygon']]; pg=Polygon(q).buffer(0)
    if pg.is_empty or pg.geom_type!='Polygon' or pg.area<20: continue
    q=np.round(np.array(pg.simplify(.6).exterior.coords)[:-1]*2).astype(int)
    bo.append([round(b['height'])]+np.diff(q,axis=0,prepend=np.zeros((1,2),int)).flatten().tolist())
print('real buildings',len(bo),'max h',max(b[0] for b in bo),'median',np.median([b[0] for b in bo]))
json.dump(dict(land=polys(nyc,8000),parks=polys(parks.difference(air),15000),near=polys(nbr,60000),streets=streets,buildings=bo,bed=[E(*r) for r in runs]),open(OUT+'city.json','w'),separators=(',',':'))
import os,gzip
for f in('net','city'): d=open(OUT+f+'.json','rb').read();print(f,len(d)//1024,'KB gz',len(gzip.compress(d))//1024)
