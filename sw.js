// 電波がないときも遊べるように、ゲームの部品を端末の中にしまっておく係
// 開くたびに新しい版を取りに行き、つながらないときだけ、しまってある版を出す
const BOX='sutasuku-1',HOME=new URL('./',self.location).href,SIDE=['icon180.png','icon192.png','icon512.jpg','manifest.json'].map(n=>HOME+n);
const FAR=['cdn.jsdelivr.net','fonts.googleapis.com','fonts.gstatic.com'],WAIT=3000;
const stored=u=>caches.open(BOX).then(b=>b.match(u,{ignoreVary:true}));

// ページの中身を読み、必要な部品がそろってからページをしまう
async function keep(text){
  if(!text.includes('id="s-title"'))return;
  const box=await caches.open(BOX),have=new Set((await box.keys()).map(r=>r.url)),want=new Set([HOME,...SIDE]);
  const get=async u=>{want.add(u);if(have.has(u))return;const r=await fetch(u,{mode:'cors',credentials:'omit'});if(!r.ok)throw Error(u);await box.put(u,r);have.add(u)};
  const all=re=>[...text.matchAll(re)].map(m=>m[1].replace(/&amp;/g,'&'));
  await Promise.all([...all(/<script src="(https:\/\/cdn\.jsdelivr\.net\/[^"]+)"/g),...SIDE].map(get));
  await box.put(HOME,new Response(text,{headers:{'Content-Type':'text/html; charset=utf-8'}}));
  // 書体は、ゲームに出てくる文字の分だけ。取れなくても遊べるので、失敗は次に開いたときにやり直す
  try{
    const used=[...new Set(text)].map(c=>c.codePointAt(0)),need=[];
    for(const u of all(/<link rel="stylesheet" href="(https:\/\/fonts\.googleapis\.com\/[^"]+)"/g)){
      await get(u);const css=await(await stored(u)).text();
      for(const [f] of css.matchAll(/@font-face\s*{[^}]*}/g)){
        const src=(f.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)||[])[1],range=(f.match(/unicode-range:([^;}]*)/)||[])[1];if(!src)continue;
        const parts=range?range.split(',').map(p=>p.trim().slice(2).split('-').map(h=>parseInt(h,16))):[[0,0x10ffff]];
        if(parts.some(([a,b=a])=>used.some(c=>c>=a&&c<=b)))need.push(src);
      }
    }
    need.forEach(u=>want.add(u));
    for(let i=0;i<need.length;i+=8)await Promise.all(need.slice(i,i+8).map(get));
    for(const u of have)if(!want.has(u))await box.delete(u);   // もう使わない部品を片づける
  }catch{}
}

self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(fetch(HOME,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('page');return r.text()}).then(keep))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const q=e.request,u=new URL(q.url);if(q.method!=='GET')return;
  if(FAR.includes(u.hostname)){e.respondWith(stored(q.url).then(r=>r||fetch(q)));return}
  const at=u.origin+u.pathname;
  if(SIDE.includes(at)){e.respondWith(fetch(q).catch(async()=>await stored(at)||Response.error()));return}
  if(q.mode!=='navigate'||at!==HOME&&at!==HOME+'index.html')return;
  const live=fetch(at+u.search,{cache:'no-cache'}),copy=live.then(r=>r.ok&&!u.search?r.clone().text():'');
  e.waitUntil(copy.then(t=>t&&keep(t)).catch(()=>{}));
  e.respondWith(stored(HOME).then(old=>{
    if(!old)return live;
    return Promise.race([live.then(r=>r.status<500?r:old,()=>old),new Promise(ok=>setTimeout(ok,WAIT,old))]);
  }));
});
