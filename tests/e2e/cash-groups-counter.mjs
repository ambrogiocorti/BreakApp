// Cassa veloce e ordini di gruppo nel banco (13/12/2026). Dati inventati,
// nessun server reale: il client finto registra le chiamate.
import {chromium,firefox,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {startDemoServer} from './support/demo-server.mjs';

const engines=Object.entries({chromium,firefox,webkit})
 .filter(([name])=>!process.env.E2E_BROWSERS||process.env.E2E_BROWSERS.split(',').includes(name));
const {server,origin}=await startDemoServer(Number(process.env.CASH_PORT||5193));
const calls=(page,names)=>page.evaluate(n=>window.demo.client.db.state.rpcCalls.filter(c=>n.includes(c.name))
 .map(c=>c.name+':'+(c.args?.p_action||c.args?.p_next||c.args?.p_method||'')+':'+(c.args?.p_amount??'')),names);
const CASH=['record_cash_operation'];
const GROUP=['scan_group_pickup','advance_group_order','record_group_counter_payment','deliver_group_order'];
try{
 for(const [name,engine] of engines){
  const browser=await engine.launch();
  for(const viewport of [{width:390,height:844},{width:1024,height:768},{width:320,height:640}]){
   const page=await browser.newPage({viewport});
   const errors=[];page.on('pageerror',e=>{if(!e.message.includes('demo.invalid'))errors.push(e.message);});

   // --- Cassa: un incasso = importo + Invio. Niente tipo, niente motivo.
   await page.goto(origin+'/__demo?as=bartender#cash-workspace');
   await page.waitForFunction(()=>window.demo?.ready);
   await page.locator('#cash-till:not([hidden])').waitFor();
   assert.equal((await page.locator('#cash-expected').innerText()).replace(/\s/g,' '),'73,40 €');
   assert.equal(await page.locator('#cash-action, #cash-movement-form').count(),0,'nessun modulo prelievi');
   assert.equal(await page.locator('#cash-income-form textarea, #cash-income-form select').count(),0);
   await page.fill('#cash-income-amount','2,50');
   await page.press('#cash-income-amount','Enter');
   await page.locator('#cash-income-pending:not([hidden])').waitFor();
   assert.match(await page.locator('#cash-income-pending-text').innerText(),/\+2,50/);
   assert.equal(await page.inputValue('#cash-income-amount'),'','campo pronto per il prossimo incasso');
   await page.waitForFunction(()=>window.demo.client.db.state.rpcCalls.some(c=>c.name==='record_cash_operation'),null,{timeout:6000});
   assert.deepEqual(await calls(page,CASH),['record_cash_operation:deposit:250']);
   const reason=await page.evaluate(()=>window.demo.client.db.state.rpcCalls.find(c=>c.name==='record_cash_operation').args.p_reason);
   assert.ok(reason.length>=10);
   // Importo frequente: un tocco solo. Annulla entro 3 secondi: non parte nulla.
   const chips=page.locator('#cash-quick .cash-chip');
   assert.ok(await chips.count()>=1);
   await chips.first().click();
   await page.locator('#cash-income-undo').click();
   await page.waitForTimeout(3300);
   assert.equal((await calls(page,CASH)).length,1);
   // Un secondo incasso mentre il primo aspetta: il primo parte subito.
   await chips.first().click();
   await page.fill('#cash-income-amount','1');await page.press('#cash-income-amount','Enter');
   await page.waitForFunction(()=>window.demo.client.db.state.rpcCalls.filter(c=>c.name==='record_cash_operation').length>=3,null,{timeout:6000});
   assert.deepEqual((await calls(page,CASH)).slice(1),['record_cash_operation:deposit:150','record_cash_operation:deposit:100']);
   // Chiusura con differenza: il motivo si sceglie con un tocco.
   await page.locator('#cash-close-panel > summary').click();
   await page.fill('#cash-counted','70');
   assert.match(await page.locator('#cash-close-diff').innerText(),/mancano/);
   await page.locator('#cash-close-chips .cash-chip').first().click();
   await page.locator('#cash-close-form button[type=submit]').click();
   await page.locator('#app-confirm-ok').click();
   await page.waitForFunction(()=>window.demo.client.db.state.rpcCalls.some(c=>c.args?.p_action==='close'),null,{timeout:4000});
   const close=await page.evaluate(()=>window.demo.client.db.state.rpcCalls.find(c=>c.args?.p_action==='close').args);
   assert.equal(close.p_amount,7000);assert.ok(close.p_reason.length>=10);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'niente scorrimento orizzontale');

   // --- Banco: i gruppi stanno nella stessa coda degli altri ordini.
   await page.goto(origin+'/__demo?as=bartender#staff-orders-section');
   await page.waitForFunction(()=>window.demo?.ready);
   const group=page.locator('#staff-orders-list .staff-group-card:has-text("Laboratorio di chimica")');
   await group.waitFor();
   assert.equal(await page.locator('#group-staff-panel').count(),0);
   // Senza QR del coordinatore niente incasso: solo «Scansiona».
   assert.match(await group.locator('.order-actions .button-primary').innerText(),/Scansiona il QR del coordinatore/);
   assert.equal(await group.locator('[data-action="group-cash"]').count(),0);
   // Da preparare: i pezzi del gruppo entrano nel totale.
   assert.match(await page.locator('#staff-production-total').innerText(),/28 pezzi/);
   // QR (qui il codice scritto): il gruppo compare nello scanner, un tocco incassa e consegna.
   await group.locator('.order-actions .button-primary').click();
   await page.locator('#staff-scan-dialog[open], dialog[open]').first().waitFor();
   await page.fill('#staff-number-input','breakapp:group:a0000000-0000-4000-8000-000000000001');
   await page.locator('#staff-number-form button[type=submit]').click();
   const scanned=page.locator('dialog[open] .staff-group-card');
   await scanned.waitFor();
   const cash=scanned.locator('[data-action="group-cash"]');
   assert.equal((await cash.innerText()).replace(/\s/g,' '),'Contanti 12,40 €');
   await cash.click();
   await scanned.locator('.ticket-undo').waitFor();
   await page.waitForFunction(()=>window.demo.client.db.state.rpcCalls.some(c=>c.name==='deliver_group_order'),null,{timeout:6000});
   assert.deepEqual(await calls(page,GROUP),['scan_group_pickup::','advance_group_order:ready:','record_group_counter_payment:cash:','deliver_group_order::']);
   assert.deepEqual(errors,[],name+' '+viewport.width+': '+errors.join(' | '));
   await page.screenshot({path:`/tmp/cash-groups-${name}-${viewport.width}.png`});
   await page.close();
  }
  await browser.close();
  console.log('ok',name);
 }
}finally{await server.close();}
