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
 console.log('Fasce chiuse nascoste: admin, Super Admin, cliente.');
}finally{await browser.close();await server.close();}
