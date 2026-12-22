# Clicks through the app in a real browser. Needs Python Playwright and Chrome, and a server on port 8130 fed by a stand-in feed.
import asyncio
from playwright.async_api import async_playwright
def ok(n,c,x=''): print(('PASS ' if c else 'FAIL ')+n,x)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        cx=await b.new_context(viewport={'width':1100,'height':760}); pg=await cx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)[:300]))
        async def slow(r): await asyncio.sleep(1.5); await r.continue_()
        await pg.route('**/api/history?h=*',slow)
        await pg.add_init_script('window.HOLD=1;try{localStorage.setItem("s3d.seen","1")}catch{}'); await pg.goto('http://localhost:8130/'); await pg.wait_for_function('window.APP'); await pg.wait_for_timeout(1500)
        st=lambda n=3,b=0: pg.evaluate('([n,b])=>{APP.renderer.setPixelRatio(.4);window.TS=(window.TS||1e6);for(let i=0;i<n;i++){TS+=500;APP.step(TS,.05,undefined,b)}}',[n,b]); T=pg.inner_text; vis=lambda i: pg.evaluate("i=>!document.getElementById(i).hidden",i)
        await st(5,99)
        r=await pg.evaluate("(()=>{const n=Date.now()/1000;let c=0,bad=[];for(const t of APP.net.trains.values())if(!t.moving&&t.nx<t.p.stops.length-1){c++;const a=APP.net.arrivals(APP.net.placeOf.get(t.p.stops[t.nx]),n).find(x=>x.id===t.id);if(!a||!a.here)bad.push(t.id)}return [c,bad.length]})()"); ok('1 at platform = Now',r[0]>3 and r[1]==0,r)
        t=await pg.evaluate("(()=>{const t=[...APP.net.trains.values()].find(t=>!t.moving&&t.route=='F'&&t.p.stops.length>4)||[...APP.net.trains.values()].find(t=>!t.moving&&t.p.stops.length>4);APP.pickPlace(APP.net.placeOf.get(t.p.stops[t.nx]));return [t.route,t.p.head]})()"); await st(3); bd=await T('#board'); ok('1 panel shows it',('Now' in bd) and t[1] in bd,bd[:90].replace('\n',' | '))
        ok('5 legend shown',await vis('legend'),(await T('#legend')).strip())
        ok('alert badge',await T('#bn')=='3')
        await pg.keyboard.press('m'); await pg.wait_for_timeout(500); await st(3); s=await T('#st'); ok('2 loading, no zero',('Loading' in s) and ('0 trains' not in s),s); ok('2 alerts hidden',not await vis('bell') and not await vis('legend'))
        await pg.wait_for_timeout(1600); await st(4); s=await T('#st'); ok('2 then replay with trains','Replay' in s and '0 trains'!=s.split('\n')[-1],s.replace('\n',' ')); await pg.keyboard.press('m'); await st(3); ok('2 alerts return',await vis('bell') and await vis('legend'))
        await pg.keyboard.press('u'); await pg.wait_for_timeout(1700); 
        for i in range(8): await st(4); await pg.wait_for_timeout(250)
        v=await pg.evaluate("[APP.view.pitch,APP.world.M.street.opacity,APP.veil]"); ok('3 underground tilts and fades',v[0]<.4 and v[1]<.1,[round(x,2) for x in v]); await pg.keyboard.press('u'); await st(30)
        worst=[]
        for D in (900,2500,5000,7600,11000,16000,30000):
            await pg.evaluate("D=>{APP.sel.follow=APP.sel.ride=false;APP.sel.place=APP.sel.train=null;document.getElementById('sheet').hidden=true;Object.assign(APP.view,{x:-5200,z:1900,dist:D,pitch:.8});}",D); await st(2)
            for k in range(14):
                await st(1); r=await pg.evaluate("(()=>{const h=APP.hits.filter(h=>h.place);let o=0;for(let i=0;i<h.length;i++)for(let j=0;j<i;j++){const a=h[i],b=h[j];if(a.x0+3<b.x1-3&&a.x1-3>b.x0+3&&a.y0+4<b.y1-2&&a.y1-2>b.y0+4)o++}return [h.length,o]})()"); worst.append((D,*r))
        ok('7 no label overlaps',sum(w[2] for w in worst)==0,{D:max(w[1] for w in worst if w[0]==D) for D in dict.fromkeys(w[0] for w in worst)})
        await pg.keyboard.press('/'); await pg.fill('#q','church av'); n=await pg.locator('#res .note').all_inner_texts(); ok('6 same names told apart',len(n)==3 and len(set(n))==3,n)
        ch=await T('#lines'); ok('10 shuttles named',all(x in ch for x in('42 St','Franklin Av','Rockaway')))
        c=await pg.evaluate("[...document.querySelectorAll('#lines .hot,#lines .plan')].map(b=>b.dataset.r+':'+(b.classList.contains('hot')?'alert':'planned'))"); ok('planned-work dots',c==['7:alert','F:alert','L:alert','Q:planned'],c)
        await pg.click('#near'); await pg.wait_for_timeout(600); ok('10 location help',await vis('loc'),(await T('#loc')).replace('\n',' | ')[:150]); await pg.screenshot(path='/home/claude/fr/loc.png'); await pg.get_by_text('Pick a station').click(); ok('10 pick a station instead',await pg.evaluate("document.activeElement.id")=='q' and not await vis('loc')); await pg.keyboard.press('Escape')
        ok('alert line break',await pg.evaluate("[...document.querySelectorAll('#al .tt')].some(e=>/69 St\\nAll trains/.test(e.innerText)||/69 St\\n/.test(e.textContent))"))
        await pg.evaluate("APP.pickPlace(APP.net.places.find(p=>p.name.startsWith('Court Sq')),900)"); 
        for i in range(8): await st(3,9); await pg.wait_for_timeout(250)
        await pg.keyboard.press('Escape'); await st(4); h=await pg.evaluate("(()=>{const h=APP.hits.find(h=>h.place&&h.x0>40&&h.y0>90&&h.y1<560);return [(h.x0+h.x1)/2,(h.y0+h.y1)/2]})()"); await pg.mouse.move(h[0]-3,h[1]); await pg.wait_for_timeout(120); await pg.mouse.move(*h); await pg.wait_for_timeout(120); w=await pg.locator('#tip .way').all_inner_texts(); ok('8 hover grouped by direction',len(w)>=2,(await T('#tip')).replace('\n',' | ')[:200]); await pg.screenshot(path='/home/claude/fr/tip2.png')
        for k in ('Q','F','4'):
            await pg.evaluate("k=>{const t=[...APP.net.trains.values()].find(t=>t.route==k&&t.moving&&t.h.raw<=-13);APP.pickTrain(t);APP.cab(true)}",k); await st(12); r=await pg.evaluate("[APP.veil,APP.world.tubes.visible,APP.world.tubes.children.length]"); ok('driver view in tunnel '+k,r[0]==1 and r[1],r); await pg.keyboard.press('Escape'); await st(2)
        await pg.evaluate("()=>{const t=[...APP.net.trains.values()].find(t=>t.route=='7'&&t.moving&&t.h.raw>7);APP.pickTrain(t);APP.cab(true)}"); await st(12); ok('driver view above ground',await pg.evaluate("APP.veil==0&&!APP.world.tubes.visible"))
        await pg.keyboard.press('Escape'); await st(2)
        n=await pg.evaluate("[...document.querySelectorAll('button,input,a,summary')].filter(b=>b.id!=='tbopen'&&!(b.getAttribute('aria-label')||b.innerText?.trim()||b.textContent.trim()||b.labels?.length)).map(b=>b.id||b.outerHTML.slice(0,60))"); ok('every control has a name',not n,n)
        await pg.evaluate("document.activeElement.blur()"); seen=set()
        for _ in range(24): await pg.keyboard.press('Tab'); seen.add(await pg.evaluate("document.activeElement.id||document.activeElement.className"))
        ok('controls reachable by Tab',{'open','tripb','bell','inf','moreb','dig','tm'}<=seen,sorted(seen)); ok('focus ring for keyboard',await pg.evaluate("document.body.classList.contains('kbd')"))
        await pg.mouse.click(600,500); ok('no focus ring for mouse',not await pg.evaluate("document.body.classList.contains('kbd')"))
        for k,i in (('t','trip'),('/','find'),('?','info')):
            await pg.keyboard.press(k); await st(1); v=await vis(i); await pg.keyboard.press('Escape'); await st(1); ok('key '+k,v and not await vis(i))
        await pg.keyboard.press('d'); await st(3); a=await vis('hud'); await pg.keyboard.press('Escape'); await st(2); r=await pg.evaluate('APP.sel.ride'); await pg.keyboard.press('r'); await st(3); ok('keys D and R',a and r and not await pg.evaluate("APP.sel.ride"))
        await pg.click('#open'); await pg.click('#lines [data-r=Q]'); await st(3); ok('whole line and health',await vis('health') and len(await T('#health'))>20,(await T('#health'))[:120].replace('\n',' | '))
        await pg.evaluate("APP.extras.flip('simple')"); await st(4); ok('simple graphics',await pg.evaluate("!APP.renderer.shadowMap.enabled")); await pg.evaluate("APP.extras.flip('simple')"); await st(3)
        ok('no script errors',not errs,errs); await b.close()
asyncio.run(main())
