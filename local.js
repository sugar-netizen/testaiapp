// On-device storage, using the same calls the journal already makes
(()=>{
const open=new Promise((ok,no)=>{const r=indexedDB.open('my-journal',1);r.onupgradeneeded=()=>{r.result.createObjectStore('docs');r.result.createObjectStore('pics')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const run=async(store,mode,fn)=>{const d=await open;return new Promise((ok,no)=>{const t=d.transaction(store,mode),q=fn(t.objectStore(store));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
window.urls={};
let listener,root;
const notify=async()=>{
  if(!listener)return;
  const range=IDBKeyRange.bound(root+'/',root+'/\uffff');
  const keys=await run('docs','readonly',s=>s.getAllKeys(range)),vals=await run('docs','readonly',s=>s.getAll(range));
  listener({docs:keys.map((k,i)=>({id:k.slice(root.length+1),v:vals[i]})).filter(x=>!x.id.includes('/')).map(x=>({id:x.id,data:()=>x.v}))});
};
const db={collection:path=>({
  doc:id=>{const k=path+'/'+id;return{
    get:async()=>{const v=await run('docs','readonly',s=>s.get(k));return{data:()=>v}},
    set:async v=>{await run('docs','readwrite',s=>s.put(v,k));await notify()},
    update:async v=>{const old=await run('docs','readonly',s=>s.get(k));await run('docs','readwrite',s=>s.put({...old,...v},k));await notify()},
    delete:async()=>{await run('docs','readwrite',s=>s.delete(k));await notify()}
  }},
  onSnapshot:async(cb,err)=>{try{
    const ids=await run('pics','readonly',s=>s.getAllKeys()),blobs=await run('pics','readonly',s=>s.getAll());
    ids.forEach((id,i)=>urls[id]=URL.createObjectURL(new Blob([blobs[i]],{type:'image/jpeg'})));
    root=path;listener=cb;await notify();
  }catch(e){err(e)}}
})};
const assets={
  upload:async b=>{const id=crypto.randomUUID(),buf=await b.arrayBuffer();await run('pics','readwrite',s=>s.put(buf,id));urls[id]=URL.createObjectURL(b);return{id}},
  delete:id=>run('pics','readwrite',s=>s.delete(id))
};
const downloads={save:({filename,data})=>new Promise((ok,no)=>{
  const box=document.getElementById('bstatus'),b=document.createElement('button');
  b.textContent='Tap to save '+filename;box.textContent='';box.append(b);
  b.onclick=async()=>{
    const file=new File([data],filename,{type:data.type||'application/octet-stream'});
    try{
      if(navigator.canShare&&navigator.canShare({files:[file]}))await navigator.share({files:[file]});
      else{const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=filename;a.click()}
      ok()
    }catch(e){no(e.name==='AbortError'?{code:'declined'}:e)}
  };
})};
const all={db,assets,downloads,user:{id:async()=>'me'}};
window.claude={use:async n=>all[n]};
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
})();

// Full backup and restore
(()=>{
const card=document.getElementById('backup'),status=document.getElementById('bstatus');
const open=()=>new Promise((ok,no)=>{const r=indexedDB.open('my-journal',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const read=async(d,name)=>{const s=d.transaction(name).objectStore(name);return Promise.all([req(s.getAllKeys()),req(s.getAll())])};
const b64=buf=>new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.readAsDataURL(new Blob([buf]))});
const row=document.createElement('div');row.className='row';row.style.marginTop='10px';
row.innerHTML='<button class="main">Full backup (for restoring)</button><button>Restore a backup</button><input type="file" accept=".json,application/json" hidden>';
card.insertBefore(row,status);
const [save,restore,input]=row.children;
save.onclick=async()=>{
  try{
    status.textContent='Preparing your backup…';
    const d=await open(),[dk,dv]=await read(d,'docs'),[pk,pv]=await read(d,'pics');
    const pics=await Promise.all(pk.map(async(k,i)=>[k,await b64(pv[i])]));
    const data=new Blob([JSON.stringify({app:'my-journal',docs:dk.map((k,i)=>[k,dv[i]]),pics})],{type:'application/json'});
    await window.claude.use('downloads').then(x=>x.save({filename:'journal-full-backup-'+new Date().toISOString().slice(0,10)+'.json',data}));
    status.textContent='Backup handed off. Check that the file is in iCloud Drive.';
  }catch(e){status.textContent='Backup not saved. Please try again.'}
};
restore.onclick=()=>{input.value='';input.click()};
input.onchange=async()=>{
  try{
    const j=JSON.parse(await input.files[0].text());
    if(j.app!=='my-journal')throw 0;
    const pics=j.pics.map(([k,v])=>[k,Uint8Array.from(atob(v),c=>c.charCodeAt(0)).buffer]);
    const d=await open(),t=d.transaction(['docs','pics'],'readwrite');
    for(const [k,v] of j.docs)t.objectStore('docs').put(v,k);
    for(const [k,v] of pics)t.objectStore('pics').put(v,k);
    t.oncomplete=()=>location.reload();
    t.onerror=()=>status.textContent='Restore failed. Nothing was changed.';
  }catch(e){status.textContent='That isn’t a full backup file from this journal.'}
};
})();
