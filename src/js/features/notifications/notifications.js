import {usefulNotices,isRoutineNotice} from './routine-notices.js';
import {notificationSummary} from '../../../../supabase/functions/_shared/notice-summary.mjs';
import {icon} from '../../core/icons.js';
const byId=id=>document.getElementById(id);
const OFFER_KEY='breakapp:push-offer-dismissed';
const OFFER_PAUSE_MS=30*24*60*60*1000;

// Revoke browser endpoint when signing out of a shared school device.
// Always unsubscribe locally, even when the remote deletion fails.
export async function revokeDevicePush(client){
 if(!('serviceWorker' in navigator))return;
 const registration=await navigator.serviceWorker.getRegistration();
 const subscription=await registration?.pushManager?.getSubscription();
 if(!subscription)return;
 let serverError=null;
 try {
  const {error}=await client.rpc('disable_my_push_subscription',{
   p_endpoint:subscription.endpoint
  });
  serverError=error;
 }catch(error){serverError=error;}
 const removed=await subscription.unsubscribe();
 if(!removed||serverError)
  throw new Error('Non siamo riusciti a disattivare le notifiche su questo dispositivo. Riprova o bloccale dalle impostazioni del browser.');
}

const make=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
export function noticeCategory(type=''){
 if(type.startsWith('group_'))return {label:'Gruppo',icon:'UsersRound',tone:'group'};
 if(type.startsWith('support_'))return {label:'Assistenza',icon:'MessageSquareText',tone:'support'};
 if(type.includes('refund'))return {label:'Rimborso',icon:'Receipt',tone:'money'};
 if(type.includes('payment'))return {label:'Pagamento',icon:'Receipt',tone:'money'};
 if(type==='pickup_reminder')return {label:'Ritiro',icon:'ShoppingBag',tone:'order'};
 if(type.startsWith('school_')||type==='cash_anomaly'||type.includes('closing_reminder'))
   return {label:'Avviso scuola',icon:'Bell',tone:'warning'};
 if(!type||!type.includes('order')&&!type.includes('pickup'))
   return {label:'Aggiornamento',icon:'Bell',tone:'order'};
 return {label:'Ordine',icon:'ClipboardList',tone:'order'};
}
const romeDay=date=>date.toLocaleDateString('it-IT',{timeZone:'Europe/Rome'});
export function noticeDay(value,now=new Date()){
 const time=new Date(value);
 if(Number.isNaN(time.getTime()))return 'Precedenti';
 if(romeDay(time)===romeDay(now))return 'Oggi';
 if(romeDay(time)===romeDay(new Date(now.getTime()-864e5)))return 'Ieri';
 return 'Precedenti';
}
export function noticeTime(value,now=new Date()){
 const time=new Date(value);
 if(Number.isNaN(time.getTime()))return 'Data non disponibile';
 const clock=time.toLocaleTimeString('it-IT',{timeZone:'Europe/Rome',hour:'2-digit',minute:'2-digit'});
 const day=noticeDay(time,now);
 if(day==='Oggi')return 'Oggi, '+clock;
 if(day==='Ieri')return 'Ieri, '+clock;
 const sameYear=time.getFullYear()===now.getFullYear();
 return time.toLocaleDateString('it-IT',{timeZone:'Europe/Rome',day:'numeric',month:'short',...(sameYear?{}:{year:'numeric'})})+', '+clock;
}
// Where a notice leads inside the app.
export function noticeTarget(row){
 if(row?.group_id)return {route:'groups',label:'Apri gruppo'};
 if(row?.ticket_id)return {route:'support-center',label:'Apri richiesta'};
 if(row?.event_type==='cash_anomaly')return {route:'cash-workspace',label:'Apri cassa'};
 if(row?.order_id)return {route:'orders',label:'Vedi ordine',orderId:row.order_id};
 return null;
}
// What this device can do with push, in words a student understands.
export function pushSupport(env){
 const {secure,hasApi,ios,standalone,permission,active}=env;
 if(active)return {state:'active',text:'Attive su questo dispositivo. Ti avvisiamo anche ad app chiusa.'};
 if(ios&&!standalone)return {state:'install',text:'Su iPhone e iPad: tocca Condividi, poi «Aggiungi alla schermata Home». Apri BreakApp dall’icona e attiva qui le notifiche.'};
 if(!secure||!hasApi)return {state:'unsupported',text:'Questo browser non supporta le notifiche. Gli avvisi restano qui, nell’app.'};
 if(permission==='denied')return {state:'blocked',text:'Notifiche bloccate per BreakApp. Riattivale dalle impostazioni del browser (icona accanto all’indirizzo) o del telefono, poi torna qui.'};
 return {state:'off',text:'Spente su questo dispositivo. Attivale per sapere subito se il bar annulla o sposta un ordine.'};
}

export function initializeInAppNotifications(client){
 if(!client)return;
 const toggle=byId('notifications-toggle'),dialog=byId('notifications-dialog'),
 count=byId('notifications-unread'),list=byId('notifications-list'),
 feedback=byId('notifications-feedback');
 const markAll=byId('notifications-mark-all'),summary=byId('notifications-summary');
 const deviceState=byId('notifications-device-state'),enablePush=byId('notifications-push'),disablePush=byId('notifications-push-disable');
 const devicePrompt=byId('notifications-device-prompt'),devicePromptText=byId('notifications-device-prompt-text'),devicePromptButton=byId('notifications-device-prompt-button');
 const offer=byId('push-offer');
 const preferenceFields=['browser_alerts','push_orders','push_groups','push_support','push_announcements'];
 const preferenceInput=key=>byId('notice-'+key.replaceAll('_','-'));
 let user=null,channel=null,poll=null,epoch=0,preferences=null,preferencesEpoch=0,rowsCache=[],pushActive=false,pending=null;
 toggle.replaceChildren(icon('Bell'),count);

 const report=(value,error=false)=>{feedback.textContent=value;feedback.dataset.type=error?'error':'information';};
 const isIos=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const isStandalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
 const hasPushApi=()=>'Notification' in window&&'PushManager' in window&&'serviceWorker' in navigator;

 async function currentSubscription(){
  if(!('serviceWorker' in navigator))return null;
  try{return await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription()||null;}
  catch{return null;}
 }
 async function deviceSupport(){
  // Revoking an existing subscription is possible even when the current
  // browser does not expose the full PushManager/Notification API anymore.
  pushActive=Boolean(await currentSubscription());
  return pushSupport({secure:window.isSecureContext,hasApi:hasPushApi(),ios:isIos(),standalone:isStandalone(),
   permission:'Notification' in window?Notification.permission:'unsupported',active:pushActive});
 }
 async function updateDeviceState(){
  if(!user)return;
  const support=await deviceSupport();
  if(!user)return;
  deviceState.textContent=support.text;deviceState.dataset.state=support.state;
  enablePush.hidden=support.state!=='off';enablePush.disabled=false;
  disablePush.hidden=support.state!=='active';disablePush.disabled=false;
  // Short call to action at the top of the inbox, only when it can work.
  const showPrompt=support.state==='off'||support.state==='install';
  devicePrompt.hidden=!showPrompt;
  if(showPrompt){
   devicePromptText.textContent=support.state==='install'
    ?'Per ricevere le notifiche su iPhone, aggiungi BreakApp alla schermata Home.'
    :'Ricevi un avviso se il bar annulla o sposta un ordine.';
   devicePromptButton.hidden=support.state!=='off';
  }
  if(support.state!=='off')hideOffer();
 }

 // --- Banner inside the app, for notices that arrive while it is open ----
 function showBanner(row){
  const region=byId('toast-region');if(!region)return;
  const item=make('div','','toast notice-toast');item.setAttribute('role','status');
  const text=make('p',row.message);
  const open=make('button','Apri','notice-toast-action');open.type='button';
  open.addEventListener('click',()=>{item.remove();void openNotice(row);});
  item.append(text,open);
  region.append(item);
  while(region.childElementCount>3)region.firstElementChild.remove();
  setTimeout(()=>item.remove(),7000);
 }
 async function closeSystemNotice(row){
  try{
   const registration=await navigator.serviceWorker?.getRegistration();
   const tag=notificationSummary({job_id:row.id,notice_id:row.id,event_type:row.event_type,order_id:row.order_id,group_id:row.group_id,ticket_id:row.ticket_id}).tag;
   for(const n of await registration?.getNotifications?.({tag})||[])if(n.data?.notice_id===row.id||!n.data?.notice_id)n.close();
  }catch{/* nothing to close */}
 }
 async function systemNotice(row){
  // Only while the app is open in the background and this device has no
  // push subscription: otherwise the push from the server already shows it.
  if(pushActive||preferences?.browser_alerts===false||!('Notification' in window)||Notification.permission!=='granted')return;
  const s=notificationSummary({job_id:row.id,notice_id:row.id,event_type:row.event_type,order_id:row.order_id,group_id:row.group_id,ticket_id:row.ticket_id,message:row.message});
  try{
   const registration=await navigator.serviceWorker?.ready;
   const url=new URL(s.url,new URL(import.meta.env.BASE_URL,location.origin)).href;
   await registration?.showNotification(s.title,{body:s.body,tag:s.tag,renotify:true,lang:'it',
     icon:`${import.meta.env.BASE_URL}icon-192.png`,data:{url,notice_id:row.id}});
  }catch{/* the inbox remains the reference */}
 }
 function arrived(row){
  if(!row||isRoutineNotice(row))return;
  if(document.visibilityState==='visible'){
   if(preferences?.browser_alerts!==false&&!dialog.open)showBanner(row);
   // A push for the same notice may have reached the tray too: the person
   // is looking at the app, so the duplicate goes away.
   setTimeout(()=>void closeSystemNotice(row),1500);
  }else void systemNotice(row);
 }

 // --- Inbox ---------------------------------------------------------------
 function setBadge(unread){
  count.hidden=!unread;count.textContent=unread>99?'99+':String(unread);
  toggle.setAttribute('aria-label',unread?'Notifiche, '+unread+' da leggere':'Notifiche');
  try{
   if(unread&&navigator.setAppBadge)void navigator.setAppBadge(unread).catch(()=>{});
   else if(navigator.clearAppBadge)void navigator.clearAppBadge().catch(()=>{});
  }catch{/* badge is optional */}
 }
 function renderRows(rows){
  rowsCache=rows;
  list.replaceChildren();
  const unread=rows.filter(row=>!row.read_at).length;
  setBadge(unread);
  summary.textContent=unread?(unread===1?'1 da leggere':unread+' da leggere'):rows.length?'Tutto letto':'';
  markAll.hidden=!unread;
  if(!rows.length){
   const empty=make('div','','notice-empty');
   const mark=make('span','','notice-empty-icon');mark.append(icon('Bell'));
   empty.append(mark,make('strong','Nessuna notifica'),make('p','Ti scriviamo qui solo quando serve: un ordine annullato o spostato, il promemoria del ritiro, i gruppi e l’assistenza.'));
   list.append(empty);return;
  }
  let day=null,group=null;
  for(const n of rows){
   const label=noticeDay(n.created_at);
   if(label!==day){
    day=label;
    const section=make('section','','notice-day');section.setAttribute('aria-label',label);
    section.append(make('h3',label,'notice-day-title'));
    group=make('ul','','notice-day-list');section.append(group);list.append(section);
   }
   const category=noticeCategory(n.event_type),target=noticeTarget(n);
   const li=make('li');
   const row=make('button','','notice-row'+(n.read_at?'':' notice-unread'));
   row.type='button';row.dataset.tone=category.tone;row.dataset.noticeId=n.id;
   const symbol=make('span','','notice-symbol');symbol.append(icon(category.icon));
   const content=make('span','','notice-content'),meta=make('span','','notice-meta');
   meta.append(make('strong',category.label));
   const time=make('time',noticeTime(n.created_at));time.dateTime=n.created_at;meta.append(time);
   content.append(meta,make('span',n.message,'notice-text'));
   if(target)content.append(make('span',target.label,'notice-link'));
   if(!n.read_at){const dot=make('span','','notice-dot');dot.setAttribute('aria-label','Da leggere');row.append(symbol,content,dot);}
   else row.append(symbol,content);
   row.addEventListener('click',()=>void openNotice(n));
   li.append(row);group.append(li);
  }
 }
 async function markRead(ids){
  if(!user||!ids.length)return true;
  const uid=user.id;
  const {error}=await client.from('customer_notifications').update({read_at:new Date().toISOString()})
   .eq('user_id',uid).in('id',ids).is('read_at',null);
  if(error){if(user?.id===uid)report('Non riesco ad aggiornare le notifiche. Controlla la connessione e riprova.',true);return false;}
  return true;
 }
 function highlightOrder(orderId){
  const started=Date.now();
  const tick=()=>{
   const card=document.querySelector(`#orders [data-order-id="${CSS.escape(orderId)}"]`);
   if(card&&!card.closest('[hidden]')){
    card.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    card.classList.add('is-highlighted');setTimeout(()=>card.classList.remove('is-highlighted'),2600);
    return;
   }
   if(Date.now()-started<5000)setTimeout(tick,150);
  };
  tick();
 }
 async function openNotice(row){
  if(!row)return;
  if(!row.read_at){row.read_at=new Date().toISOString();renderRows(rowsCache);void markRead([row.id]);}
  const target=noticeTarget(row);
  if(!target){if(!dialog.open)openDialog(false);highlightRow(row.id);return;}
  if(dialog.open)dialog.close();
  if(location.hash!=='#'+target.route)location.hash=target.route;
  if(target.orderId)highlightOrder(target.orderId);
 }
 function highlightRow(id){
  const node=list.querySelector(`[data-notice-id="${CSS.escape(id)}"]`);
  if(node){node.focus();node.scrollIntoView({block:'nearest'});}
 }
 // A tap on a system notification: open the right place and mark it read.
 async function openFromSystem({noticeId,route}){
  if(!user){pending={noticeId,route};return;}
  let row=rowsCache.find(r=>r.id===noticeId);
  if(!row&&noticeId){
   const {data}=await client.from('customer_notifications')
    .select('id,message,event_type,created_at,read_at,group_id,ticket_id,order_id')
    .eq('user_id',user.id).eq('id',noticeId).maybeSingle();
   row=data||null;
  }
  if(row)await openNotice(row);
  else if(route==='avvisi')openDialog(false);
  else if(route&&location.hash!=='#'+route)location.hash=route;
 }
 function readLaunchNotice(){
  const params=new URLSearchParams(location.search);
  const noticeId=params.get('avviso');
  if(!noticeId)return;
  params.delete('avviso');
  const query=params.toString();
  history.replaceState(history.state,'',location.pathname+(query?'?'+query:'')+location.hash);
  if(/^[0-9a-f-]{36}$/i.test(noticeId))pending={noticeId,route:location.hash.slice(1)};
 }

 list.addEventListener('keydown',event=>{
  if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
  const rows=[...list.querySelectorAll('.notice-row')],i=rows.indexOf(document.activeElement);
  if(i<0)return;event.preventDefault();
  rows[Math.max(0,Math.min(rows.length-1,i+(event.key==='ArrowDown'?1:-1)))].focus();
 });
 markAll.addEventListener('click',async()=>{
  if(!user)return;
  const uid=user.id,ids=rowsCache.filter(row=>!row.read_at).map(row=>row.id);
  if(!ids.length)return;
  markAll.disabled=true;
  try{
   if(await markRead(ids)&&user?.id===uid){await load();report('');}
  }finally{markAll.disabled=false;}
 });
 async function load(){
  if(!user)return;
  const current=++epoch,uid=user.id;
  const {data,error}=await client.from('customer_notifications')
   .select('id,message,event_type,created_at,read_at,group_id,ticket_id,order_id')
   .eq('user_id',uid).order('created_at',{ascending:false}).limit(60);
  if(current!==epoch||user?.id!==uid)return;
  if(error){report('Non riesco a caricare le notifiche. Controlla la connessione e riprova.',true);return;}
  renderRows(usefulNotices(data));
  if(feedback.dataset.type==='error')report('');
  if(pending){const next=pending;pending=null;void openFromSystem(next);}
 }
 async function loadPreferences(){
  if(!user)return;
  const current=++preferencesEpoch,uid=user.id;
  const {data,error}=await client.rpc('get_my_notification_preferences');
  if(current!==preferencesEpoch||user?.id!==uid)return;
  if(error){preferences=null;return;}
  preferences=data;
  for(const key of preferenceFields)preferenceInput(key).checked=data?.[key]!==false;
 }
 function stop(){
  epoch++;
  preferencesEpoch++;preferences=null;
  if(channel){void client.removeChannel(channel);channel=null;}
  if(poll){clearInterval(poll);poll=null;}
  list.replaceChildren();rowsCache=[];setBadge(0);toggle.hidden=true;hideOffer();
  if(dialog.open)dialog.close();
 }
 function session(next){
  if(user?.id===next?.id)return;
  stop();
  user=next;
  if(!user)return;
  toggle.hidden=false;
  void loadPreferences();
  void load();
  void updateDeviceState();
  // RLS restricts row delivery to the owner. Polling is fallback for
  // restrictive networks/browser suspensions or unconfigured Realtime.
  channel=client.channel('breakapp-notices-'+user.id);
  channel.on('postgres_changes',{event:'INSERT',schema:'public',
   table:'customer_notifications',filter:'user_id=eq.'+user.id},payload=>{
    if(!user||payload.new.user_id!==user.id)return;
    arrived(payload.new);
    void load();
   }).on('postgres_changes',{event:'UPDATE',schema:'public',
    table:'customer_notifications',filter:'user_id=eq.'+user.id},()=>void load())
   .subscribe();
  poll=setInterval(()=>{if(document.visibilityState==='visible')void load();},60000);
 }

 function vapidBytes(value){
  const normalized=value.replace(/-/g,'+').replace(/_/g,'/');
  const data=atob(normalized.padEnd(Math.ceil(normalized.length/4)*4,'='));
  return Uint8Array.from(data,ch=>ch.charCodeAt(0));
 }
 async function subscribeBackground(){
  if(!user)throw new Error('Accedi per attivare le notifiche.');
  const uid=user.id;
  if(!window.isSecureContext||!hasPushApi())
   throw new Error('Questo browser non supporta le notifiche. Gli avvisi restano qui, nell’app.');
  if(isIos()&&!isStandalone())
   throw new Error('Su iPhone e iPad aggiungi BreakApp alla schermata Home e aprila dall’icona.');
  // WebKit requires the permission prompt to be initiated directly by the
  // user's tap, before any unrelated asynchronous network request.
  const grant=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(grant!=='granted')throw new Error(grant==='denied'
   ?'Hai bloccato le notifiche. Puoi riattivarle dalle impostazioni del browser.'
   :'Notifiche non attivate. Puoi riprovare quando vuoi.');
  let keyData=null,keyResponse=null;
  try{keyResponse=await fetch(client.supabaseUrl+'/functions/v1/push-public-key');keyData=await keyResponse.json();}
  catch{throw new Error('Connessione assente: riprova tra poco.');}
  if(!keyResponse.ok||!keyData?.public_key)
   throw new Error('Il servizio notifiche non è disponibile in questo momento. Riprova più tardi.');
  const sw=await navigator.serviceWorker.ready;
  let subscription=await sw.pushManager.getSubscription();
  if(!subscription){
   subscription=await sw.pushManager.subscribe({
    userVisibleOnly:true,applicationServerKey:vapidBytes(keyData.public_key)
   });
  }
  const publicData=subscription.toJSON();
  if(user?.id!==uid){await subscription.unsubscribe();throw new Error('Account cambiato: riprova.');}
  if(!publicData.endpoint||!publicData.keys?.p256dh||!publicData.keys?.auth)
   throw new Error('Il browser non ha completato l’attivazione. Riprova.');
  // An endpoint must never remain registered under two different accounts
  // on a shared device: the RPC transfers ownership and expires stale jobs.
  const {error}=await client.rpc('register_my_push_subscription',{
   p_endpoint:publicData.endpoint,p_p256dh:publicData.keys.p256dh,
   p_auth_key:publicData.keys.auth
  });
  if(error)throw new Error('Attivazione non salvata. Controlla la connessione e riprova.');
  return 'Notifiche attive su questo dispositivo.';
 }
 async function activate(button,{onDone}={}){
  if(!user)return;
  button.disabled=true;
  try{const message=await subscribeBackground();report(message);onDone?.(true,message);}
  catch(error){report(error.message||'Attivazione non riuscita.',true);onDone?.(false,error.message);}
  finally{button.disabled=false;void updateDeviceState();}
 }

 // Preferences save as soon as a switch changes: no separate Save button.
 const form=byId('notification-preferences-form');
 form.addEventListener('submit',event=>event.preventDefault());
 form.addEventListener('change',async event=>{
  const input=event.target.closest('input[type="checkbox"]');
  if(!input||!user)return;
  const uid=user.id,current=++preferencesEpoch;
  const args=Object.fromEntries(preferenceFields.map(key=>['p_'+key,preferenceInput(key).checked]));
  input.disabled=true;
  try{
   const {data,error}=await client.rpc('set_my_notification_preferences',args);
   if(user?.id!==uid||current!==preferencesEpoch)return;
   if(error)throw error;
   preferences=data;report('Preferenze salvate.');
  }catch{
   if(user?.id===uid){input.checked=!input.checked;report('Preferenza non salvata. Controlla la connessione e riprova.',true);}
  }finally{input.disabled=false;}
 });
 disablePush.addEventListener('click',async()=>{
  if(!user)return;
  const uid=user.id;disablePush.disabled=true;
  try{await revokeDevicePush(client);if(user?.id===uid)report('Notifiche disattivate su questo dispositivo.');}
  catch(error){if(user?.id===uid)report(error.message,true);}
  finally{disablePush.disabled=false;void updateDeviceState();}
 });
 enablePush.addEventListener('click',()=>void activate(enablePush));
 devicePromptButton.addEventListener('click',()=>void activate(devicePromptButton));

 function openDialog(refresh=true){
  if(!user)return;
  if(!dialog.open)dialog.showModal();
  if(refresh){void loadPreferences();void load();void updateDeviceState();}
 }
 toggle.addEventListener('click',()=>openDialog());
 byId('notifications-close').addEventListener('click',()=>dialog.close());

 // --- Ask for permission at the right moment: right after the first order ---
 function offerDismissed(){
  try{return Date.now()-Number(localStorage.getItem(OFFER_KEY)||0)<OFFER_PAUSE_MS;}catch{return false;}
 }
 function hideOffer(){if(offer)offer.hidden=true;}
 async function maybeOffer(){
  if(!offer||!user||offerDismissed())return;
  const support=await deviceSupport();
  if(support.state!=='off'||!user)return;
  byId('push-offer-feedback').textContent='';
  offer.hidden=false;
 }
 if(offer){
  byId('push-offer-accept').addEventListener('click',event=>void activate(event.currentTarget,{onDone:(ok,message)=>{
   if(ok)hideOffer();else byId('push-offer-feedback').textContent=message||'';
  }}));
  byId('push-offer-dismiss').addEventListener('click',()=>{
   try{localStorage.setItem(OFFER_KEY,String(Date.now()));}catch{/* session-only dismissal */}
   hideOffer();
  });
 }
 window.addEventListener('breakapp:order-placed',()=>void maybeOffer());
 window.addEventListener('breakapp:notices-changed',()=>void load());

 navigator.serviceWorker?.addEventListener('message',event=>{
  const data=event.data||{};
  if(data.type==='breakapp:push')void load();
  if(data.type==='breakapp:open-notice')void openFromSystem({noticeId:data.notice_id,route:data.route});
 });
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&user){void load();void updateDeviceState();}
 });
 readLaunchNotice();
 client.auth.onAuthStateChange((_e,s)=>queueMicrotask(()=>session(s?.user||null)));
 client.auth.getUser().then(({data,error})=>{if(!error)session(data?.user||null);});
}
