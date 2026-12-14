// Ordini di gruppo nel banco, con il ritiro unico e il saldo controllati dal server.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {groupTicket,groupTicketActions,parseGroupToken,scanValid,groupHandOver} from '../../src/js/features/orders/group-counter.js';
import {boardOrders,productionTotals} from '../../src/js/features/orders/staff-board.js';
const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const summary={id:'go-1',title:'Merenda 3C',status:'confirmed',total_cents:2140,pickup_window_id:'w1'};
const details={school_id:'s1',bar_id:'b1',status:'confirmed',total_cents:2140,due_cents:1240,lines:[{name:'Focaccia',quantity:4},{name:'Succo',quantity:6}]};
const window={service_date:'2026-12-14',starts_at:'10:00:00',ends_at:'10:15:00'};

test('a group becomes a counter ticket with real lines, slot and amount due',()=>{
  const t=groupTicket(summary,details,window);
  assert.equal(t.kind,'group');assert.equal(t.id,'group:go-1');
  assert.equal(t.payment_status,'due');assert.equal(t.due_cents,1240);
  assert.deepEqual(t.order_items,[{product_name:'Focaccia',quantity:4},{product_name:'Succo',quantity:6}]);
  const stages=boardOrders([t],{search:'merenda'});
  assert.equal(stages.find(s=>s.key==='pending').orders.length,1);
  assert.deepEqual(productionTotals([t]).map(x=>x.quantity),[6,4]);
});

test('without the coordinator QR the only money action is scanning',()=>{
  const t=groupTicket(summary,details,window);
  assert.deepEqual(groupTicketActions(t).map(a=>a.key),['group-scan','group-ready']);
  assert.deepEqual(groupTicketActions(t,{scanned:true}).map(a=>a.key),['group-cash','group-pos','group-ready']);
  const paid=groupTicket({...summary,status:'ready'},{...details,status:'ready',due_cents:0},window);
  assert.deepEqual(groupTicketActions(paid,{scanned:true}).map(a=>a.key),['group-deliver']);
  assert.deepEqual(groupTicketActions({...paid,status:'delivered'},{scanned:true}),[]);
});

test('counter discount is applied to the group cash button',()=>{
  const t=groupTicket(summary,{...details,counter_due_cents:1180,counter_discount_bps:500},window);
  assert.equal(groupTicketActions(t,{scanned:true})[0].label.replace(/\s/g,' '),'Contanti 11,80 €');
});

test('group QR codes and scan lease',()=>{
  assert.equal(parseGroupToken('breakapp:group:A0000000-0000-4000-8000-000000000001'),'a0000000-0000-4000-8000-000000000001');
  assert.equal(parseGroupToken('123'),null);
  assert.equal(scanValid(new Date(Date.now()+60000).toISOString()),true);
  assert.equal(scanValid(new Date(Date.now()-1).toISOString()),false);
  assert.equal(scanValid(undefined),false);
});

test('one tap: ready, payment, single delivery, in this order',async()=>{
  const calls=[];
  const client={rpc:async(name,args)=>{calls.push(name+':'+(args.p_next||args.p_method||''));return {data:null,error:null};}};
  const t=groupTicket(summary,details,window);
  assert.equal((await groupHandOver(client,t,'cash')).ok,true);
  assert.deepEqual(calls,['advance_group_order:ready','record_group_counter_payment:cash','deliver_group_order:']);
  const failing={rpc:async name=>name==='deliver_group_order'?{error:{message:'Gruppo non pronto o scansione QR scaduta'}}:{error:null}};
  const out=await groupHandOver(failing,{...t,status:'ready'},null);
  assert.equal(out.ok,false);assert.match(out.message,/scaduto/);
});

test('the separate group panel is gone and groups share the counter board',()=>{
  const html=read('index.html');
  assert.doesNotMatch(html,/id="group-staff-panel"/);
  const orders=read('src/js/features/orders/orders.js');
  assert.match(orders,/staffOrders=orders\.concat\(groupTickets\)/);
  assert.match(read('src/js/features/orders/pickup-qr.js'),/groupToken:token/);
});
