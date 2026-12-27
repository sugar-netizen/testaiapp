const C='journal-v2',F=['./','index.html','local.js','jspdf.umd.min.js','jszip.min.js','docx.js','manifest.json','icon.png'];
self.oninstall=e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))))};
self.onactivate=e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('journal-')&&n!==C).map(n=>caches.delete(n)))));
self.onfetch=e=>e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)));
