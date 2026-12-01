// Browser tests of the actual ES module with a controlled API fixture.
// Tenant and permission checks are covered separately by notification-preferences.sql.
import {chromium,firefox,webkit} from 'playwright';
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';

const site='http://127.0.0.1:5174';
const shots=process.env.NOTIFICATION_SHOTS||'';
const markup=readFileSync('index.html','utf8').match(/<dialog id="notifications-dialog"[\s\S]*?<\/dialog>/)?.[0];
assert.ok(markup);
const fixture=`<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/css/app.css"></head><body>
<button id="notifications-toggle" class="icon-button notice-button" hidden><span id="notifications-unread" class="notice-count" hidden></span></button>${markup}
<section id="orders"><article class="order-card customer-order" data-order-id="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"><h3>Ordine #12</h3></article></section>
<div id="toast-region" class="toast-region"></div>
<script type="module">
import {initializeInAppNotifications} from '/src/js/features/notifications/notifications.js';
const now=Date.now(),iso=ms=>new Date(now-ms).toISOString();
const state=window.fixture={prefs:{browser_alerts:true,push_orders:true,push_groups:true,push_support:true,push_announcements:true},
 calls:[],saves:0,unsubscribed:0,disabled:0,handlers:{},
 notices:[
  {id:'11111111-2222-4333-8444-555555555551',event_type:'order_status',order_id:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',message:'Non hai ritirato in tempo: il tuo ordine è passato alla fascia 11:40–12:00.',created_at:iso(60e3),read_at:null},
  {id:'11111111-2222-4333-8444-555555555552',event_type:'order_status',order_id:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',message:'Ordine #11: stato aggiornato a ready.',created_at:iso(120e3),read_at:null},
  {id:'11111111-2222-4333-8444-555555555553',event_type:'group_confirmed',group_id:'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee',message:'Ordine di gruppo confermato. Il ritiro dell’intero gruppo spetta al coordinatore.',created_at:iso(26*3600e3),read_at:iso(1e3)},
  {id:'11111111-2222-4333-8444-555555555554',event_type:'support_reply',ticket_id:'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee',message:'Il bar ha risposto alla tua richiesta.',created_at:iso(5*86400e3),read_at:iso(1e3)}
 ]};
const channel={on(_kind,filter,fn){state.handlers[filter.event]=fn;return this},subscribe(){return this}};
Object.defineProperty(navigator,'serviceWorker',{value:{addEventListener(){},getRegistration:async()=>(state.subscribed?{pushManager:{getSubscription:async()=>({
 endpoint:'https://fcm.googleapis.com/fcm/send/browser_preference_test',unsubscribe:async()=>{state.unsubscribed++;state.subscribed=false;return true}
})},getNotifications:async()=>[]}:{pushManager:{getSubscription:async()=>null},getNotifications:async()=>[]})}});
state.subscribed=true;
const client={auth:{onAuthStateChange(fn){state.authChanged=fn},async getUser(){return{data:{user:{id:'fixture-user'}}}}},
 channel(){return channel},removeChannel(){},
 async rpc(name,args){
  state.calls.push({name,args});
  if(name==='get_my_notification_preferences')return{data:{...state.prefs}};
  if(name==='set_my_notification_preferences'){
   if(state.failSave)return{error:{message:'Salvataggio di prova rifiutato'}};
   for(const[key,value]of Object.entries(args))state.prefs[key.slice(2)]=value;
   state.saves++;return{data:{...state.prefs}};
  }
  if(name==='disable_my_push_subscription'){state.disabled++;return{data:true}};
  throw new Error('Unexpected RPC '+name);
 },
 from(name){if(name!=='customer_notifications')throw new Error('Unexpected table '+name);
  const q={ids:null,select(){return this},eq(){return this},is(){return this},order(){return this},limit(){return this},
   in(_k,ids){this.ids=ids;return this},maybeSingle(){return this},
   update(patch){this.patch=patch;return this},then(resolve,reject){
    if(this.patch)state.notices=state.notices.map(n=>!this.ids||this.ids.includes(n.id)?{...n,...this.patch}:n);
    return Promise.resolve({data:state.notices.map(n=>({...n}))}).then(resolve,reject)
   }};return q;
 }};
initializeInAppNotifications(client);
</script></body></html>`;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5174','--strictPort'],
 {stdio:'ignore',env:{...process.env,GITHUB_PAGES_BASE:'/'}});
let browser;
try{
 let available=false;
 for(let attempt=0;attempt<50;attempt++){
  try{available=(await fetch(site)).ok;}catch{}
  if(available)break;
  await delay(200);
 }
 assert.ok(available,'Notification test server did not start');
 for(const[name,engine]of Object.entries({chromium,firefox,webkit}).filter(([n])=>!process.env.E2E_BROWSERS||process.env.E2E_BROWSERS.split(',').includes(n))){
  browser=await engine.launch({headless:true});
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
   const page=await browser.newPage({viewport,deviceScaleFactor:shots?2:1});const tag=name+'-'+viewport.width;
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.route(site+'/__notification_fixture',route=>route.fulfill({contentType:'text/html',body:fixture}));
   await page.goto(site+'/__notification_fixture');
   await page.locator('#notifications-toggle').waitFor({state:'visible'});
   // Routine notices stay hidden: one unread useful notice, not two.
   await page.waitForFunction(()=>document.querySelector('#notifications-unread').textContent==='1');
   assert.match(await page.locator('#notifications-toggle').getAttribute('aria-label'),/1 da leggere/);
   await page.locator('#notifications-toggle').click();
   await page.waitForFunction(()=>window.fixture.calls.some(x=>x.name==='get_my_notification_preferences'));
   assert.equal(await page.locator('#notifications-list .notice-row').count(),3);
   assert.deepEqual(await page.locator('.notice-day-title').allTextContents(),['Oggi','Ieri','Precedenti']);
   if(shots)await page.screenshot({path:shots+'/inbox-'+tag+'.png'});
   await page.locator('.notice-settings > summary').click();
   assert.equal(await page.locator('#notice-push-groups').isChecked(),true);
   // Each switch saves on its own: no Save button.
   await page.locator('#notice-push-groups').click();
   await page.waitForFunction(()=>window.fixture.saves===1);
   await page.locator('#notice-push-announcements').click();
   await page.waitForFunction(()=>window.fixture.saves===2);
   assert.equal(await page.evaluate(()=>window.fixture.prefs.push_groups),false);
   assert.equal(await page.evaluate(()=>window.fixture.prefs.push_orders),true);
   assert.equal(await page.locator('#notifications-list .notice-row').count(),3,'Opt-out must preserve in-app notices');
   await page.evaluate(()=>{window.fixture.failSave=true;});
   await page.locator('#notice-push-orders').click();
   await page.waitForFunction(()=>document.querySelector('#notifications-feedback').textContent.includes('non salvata'));
   assert.equal(await page.evaluate(()=>window.fixture.prefs.push_orders),true,'Failed write changed stored preference');
   assert.equal(await page.locator('#notice-push-orders').isChecked(),true,'Switch must show the stored value after a failure');
   await page.evaluate(()=>{window.fixture.failSave=false;});
   assert.match(await page.locator('#notifications-device-state').textContent(),/Attive su questo dispositivo/);
   if(shots)await page.screenshot({path:shots+'/impostazioni-'+tag+'.png'});
   await page.locator('#notifications-push-disable').click();
   await page.waitForFunction(()=>window.fixture.unsubscribed===1&&window.fixture.disabled===1);
   await page.waitForFunction(()=>!document.querySelector('#notifications-push').hidden||document.querySelector('#notifications-device-state').dataset.state!=='active');
   await page.locator('.notice-settings > summary').click();
   // Opening a notice marks it read and leads to the order itself.
   await page.locator('#notifications-list .notice-row.notice-unread').click();
   await page.waitForFunction(()=>location.hash==='#orders'&&!document.querySelector('#notifications-dialog').open);
   await page.waitForFunction(()=>document.querySelector('#notifications-unread').hidden);
   await page.waitForFunction(()=>document.querySelector('[data-order-id]').classList.contains('is-highlighted'));
   // A notice arriving while the app is on screen shows a banner, routine ones do not.
   await page.evaluate(()=>{
    const add=row=>{window.fixture.notices.unshift(row);window.fixture.handlers.INSERT({new:row});};
    add({id:'11111111-2222-4333-8444-555555555559',user_id:'fixture-user',event_type:'order_status',message:'Ordine #13: stato aggiornato a ready.',created_at:new Date().toISOString(),read_at:null});
    add({id:'11111111-2222-4333-8444-555555555560',user_id:'fixture-user',event_type:'order_status',order_id:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',message:'Ordine annullato: chiusura straordinaria del bar.',created_at:new Date().toISOString(),read_at:null});
   });
   await page.locator('.notice-toast').waitFor({state:'visible'});
   assert.equal(await page.locator('.notice-toast').count(),1);
   assert.match(await page.locator('.notice-toast').textContent(),/chiusura straordinaria/);
   if(shots)await page.screenshot({path:shots+'/banner-'+tag+'.png'});
   await page.locator('.notice-toast-action').click();
   await page.waitForFunction(()=>window.fixture.notices.find(n=>n.id.endsWith('560')).read_at);
   await page.locator('#notifications-toggle').click();
   const size=await page.locator('#notifications-dialog').evaluate(node=>({width:node.scrollWidth,client:node.clientWidth}));
   assert.ok(size.width<=size.client+2,'Notification dialog has horizontal overflow');
   await page.evaluate(()=>window.fixture.authChanged('SIGNED_OUT',null));
   await page.waitForFunction(()=>!document.querySelector('#notifications-dialog').open);
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({browser:name,viewport,result:'PASS',scenario:'grouped inbox, routine filter, auto-saved switches, API rejection, revocation, open notice to order, live banner, logout'}));
   await page.close();
  }
  await browser.close();browser=null;
 }
}finally{await browser?.close();server.kill('SIGTERM');}
