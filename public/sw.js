// Static shell only. Financial events and same-day manifests use the encrypted IndexedDB vault.
const CACHE_NAME = 'breakapp-shell-v13';
const BASE_PATH = new URL('./', self.location.href).pathname;
const SHELL_URL = BASE_PATH;
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add(SHELL_URL)));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((names) => Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)))),
    self.clients.claim()
  ]));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Only the app shell is cached: standalone pages (privacy, termini) must never replace it.
    const isShell = url.pathname === SHELL_URL || url.pathname === BASE_PATH + 'index.html';
    event.respondWith(fetch(request).then((response) => {
      if (response.ok && isShell) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(SHELL_URL, copy)));
      }
      return response;
    }).catch(() => caches.match(SHELL_URL)));
    return;
  }
  if (url.pathname.startsWith(BASE_PATH+'assets/') || url.pathname === BASE_PATH+'icon-placeholder.svg') {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
      }
      return response;
    })));
  }
});

// Notification payloads come from push-dispatch or from the open app.
// Only same-origin URLs inside the app are ever opened.
const NOTICE_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAG=/^breakapp-(notice|order|group|ticket)-[0-9a-z-]{1,40}$/i;
function appUrl(raw){
  const base=new URL(BASE_PATH,self.location.origin);
  try{
    const candidate=new URL(raw||BASE_PATH,base);
    if(candidate.origin===self.location.origin&&candidate.pathname.startsWith(BASE_PATH))return candidate;
  }catch{/* fall back to the app shell */}
  return base;
}
async function appWindows(){
  const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  return all.filter(c=>c.url.startsWith(self.location.origin+BASE_PATH));
}

// Tap on a notification: reuse an open BreakApp window without reloading it
// (the page opens the right section and marks the notice as read), otherwise
// open a new one at the notice URL.
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const target=appUrl(event.notification.data?.url);
  const noticeId=NOTICE_ID.test(event.notification.data?.notice_id||'')?event.notification.data.notice_id:'';
  event.waitUntil(appWindows().then(async windows=>{
    const open=windows.find(c=>c.focused)||windows[0];
    if(open){
      open.postMessage({type:'breakapp:open-notice',route:target.hash.slice(1),notice_id:noticeId});
      try{await open.focus();return;}catch{/* focus can be refused: open a window below */}
    }
    await self.clients.openWindow(target.href);
  }));
});

// Background push: the service worker runs while the app is closed.
// It never changes orders or payments; it only shows the notice.
self.addEventListener('push',event=>{
  const data={title:'BreakApp',body:'Hai un nuovo avviso.',url:BASE_PATH,tag:'breakapp-notice-generic',notice_id:''};
  try{
    if(event.data){
      const value=event.data.json();
      if(typeof value.title==='string'&&value.title.trim())data.title=value.title.slice(0,70);
      if(typeof value.body==='string'&&value.body.trim())data.body=value.body.slice(0,200);
      if(typeof value.url==='string')data.url=value.url;
      if(typeof value.tag==='string'&&TAG.test(value.tag))data.tag=value.tag;
      if(typeof value.notice_id==='string'&&NOTICE_ID.test(value.notice_id))data.notice_id=value.notice_id;
    }
  }catch{/* keep the safe generic text */}
  const url=appUrl(data.url);
  event.waitUntil(appWindows().then(async windows=>{
    // The page shows its own banner when it is on screen: tell it, so it can
    // refresh the list. Browsers still require a visible notification for
    // every push, so it is shown in any case; the page closes it if read.
    for(const w of windows)w.postMessage({type:'breakapp:push',notice_id:data.notice_id,tag:data.tag});
    await self.registration.showNotification(data.title,{
      body:data.body,
      icon:BASE_PATH+'icon-192.png',
      badge:BASE_PATH+'icon-192.png',
      lang:'it',
      tag:data.tag,
      renotify:true,
      timestamp:Date.now(),
      data:{url:url.href,notice_id:data.notice_id}
    });
  }));
});
