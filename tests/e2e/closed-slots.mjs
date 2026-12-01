// Fake clock at 12:00 in Rome: the 10:00–10:15 slot of today is closed and
// must not appear in the admin, Super Admin, bartender or customer lists.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {startDemoServer} from './support/demo-server.mjs';
const out=process.env.SHOTS||'';
const {server,origin}=await startDemoServer(Number(process.env.TOUR_PORT||5191));
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome'}).format(new Date());
// 12:00 in Rome today, whatever the offset (CET or CEST).
const noon=new Date(today+'T12:00:00Z');noon.setUTCHours(12-(Number(new Intl.DateTimeFormat('en',{timeZone:'Europe/Rome',hour:'numeric',hourCycle:'h23'}).format(noon))-12));
const browser=await chromium.launch();
async function open(as,route,width=390){
 const context=await browser.newContext({viewport:{width,height:844}});
 const page=await context.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:noon});
 await page.goto(origin+'/__demo?as='+as+'#'+route);
 await page.waitForFunction(()=>window.demo?.ready);
 await page.clock.runFor(1500);
 return {page,context,errors};
}
try{
 {const {page,context,errors}=await open('admin','admin-order-setup',1280);
  const list=page.locator('#ops-slot-list');await list.waitFor();
  await page.waitForFunction(()=>document.querySelector('#ops-slot-list')?.children.length>0);
  const text=await list.innerText();
  assert.doesNotMatch(text,new RegExp(today+' · 10:00'),'admin vede la fascia chiusa');
  assert.match(text,new RegExp(today+' · 12:50'),'admin non vede la fascia ancora aperta');
  if(out)await list.screenshot({path:out+'/admin-fasce.png'});
  assert.deepEqual(errors,[]);await context.close();}
 {const {page,context,errors}=await open('platform','platform-configuration',1280);
  await page.waitForFunction(()=>document.querySelector('#pilot-windows-list')?.children.length>0);
  const text=await page.locator('#pilot-windows-list').innerText();
  assert.doesNotMatch(text,new RegExp(today+' · 10:00'),'Super Admin vede la fascia chiusa');
  assert.match(text,new RegExp(today+' · 12:50'));

  assert.deepEqual(errors,[]);await context.close();}
 {const {page,context,errors}=await open('student','menu');
  const labels=await page.locator('#order-window option').allTextContents();
  assert.ok(!labels.some(l=>/Oggi · 10:00/.test(l)),'cliente vede la fascia chiusa: '+labels);
  assert.ok(labels.some(l=>/Oggi · 12:50/.test(l)),'cliente non vede la fascia aperta: '+labels);
  assert.deepEqual(errors,[]);await context.close();}
 {// Page opened at 09:55 and left open: at 10:00 the slot leaves the picker without a reload.
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date(noon.getTime()-(2*60+5)*60000)});
  await page.goto(origin+'/__demo?as=student#menu');
  await page.waitForFunction(()=>window.demo?.ready);
  await page.clock.runFor(1500);
  const before=await page.locator('#order-window option').allTextContents();
  assert.ok(before.some(l=>/Oggi · 10:00/.test(l)),'alle 9:55 la fascia delle 10:00 deve esserci: '+before);
  await page.clock.runFor(6*60000);
  const after=await page.locator('#order-window option').allTextContents();
  assert.ok(!after.some(l=>/Oggi · 10:00/.test(l)),'alle 10:01 la fascia delle 10:00 è ancora visibile: '+after);
  assert.equal(await page.locator('.slot-options input[type=radio]').count(),after.length);
  assert.deepEqual(errors,[]);await context.close();}
 console.log('Fasce chiuse nascoste: admin, Super Admin, cliente (anche con pagina aperta).');
}finally{await browser.close();await server.close();}
