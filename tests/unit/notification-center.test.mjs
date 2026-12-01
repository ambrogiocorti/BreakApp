import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {noticeCategory,noticeTime,noticeDay,noticeTarget,pushSupport} from '../../src/js/features/notifications/notifications.js';
import {notificationSummary,lockScreenText} from '../../supabase/functions/_shared/notice-summary.mjs';

const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const ID='11111111-2222-4333-8444-555555555555',ORDER='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

test('notifications show a clear category and a human readable date',()=>{
 assert.equal(noticeCategory('group_join_requested').label,'Gruppo');
 assert.equal(noticeCategory('refund_issue').label,'Rimborso');
 assert.equal(noticeCategory('support_reply').label,'Assistenza');
 assert.equal(noticeCategory('school_announcement').label,'Avviso scuola');
 assert.equal(noticeCategory('cash_anomaly').label,'Avviso scuola');
 assert.equal(noticeCategory('order_status').label,'Ordine');
 assert.equal(noticeCategory('pickup_reminder').label,'Ritiro');
 assert.equal(noticeTime('invalid'),'Data non disponibile');
 const now=new Date('2026-11-09T15:00:00Z');
 assert.match(noticeTime('2026-11-09T12:36:01Z',now),/^Oggi, 13:36$/);
 assert.match(noticeTime('2026-11-08T12:36:01Z',now),/^Ieri, 13:36$/);
 assert.equal(noticeDay('2026-11-01T12:00:00Z',now),'Precedenti');
});

test('each notice leads to the right place, orders down to the single order',()=>{
 assert.deepEqual(noticeTarget({order_id:ORDER}),{route:'orders',label:'Vedi ordine',orderId:ORDER});
 assert.equal(noticeTarget({group_id:ID,order_id:ORDER}).route,'groups');
 assert.equal(noticeTarget({ticket_id:ID}).route,'support-center');
 assert.equal(noticeTarget({event_type:'school_announcement'}),null);
});

test('device status explains exactly what to do',()=>{
 const base={secure:true,hasApi:true,ios:false,standalone:false,permission:'default',active:false};
 assert.equal(pushSupport(base).state,'off');
 assert.equal(pushSupport({...base,active:true}).state,'active');
 assert.equal(pushSupport({...base,ios:true}).state,'install');
 assert.match(pushSupport({...base,ios:true}).text,/schermata Home/);
 assert.equal(pushSupport({...base,permission:'denied'}).state,'blocked');
 assert.equal(pushSupport({...base,hasApi:false}).state,'unsupported');
});

test('push text is the real notice, without amounts on the lock screen',()=>{
 assert.equal(lockScreenText('Il ritiro del tuo ordine è previsto tra circa 5 minuti. Saldo da pagare: € 1,20.'),
  'Il ritiro del tuo ordine è previsto tra circa 5 minuti.');
 const reminder=notificationSummary({job_id:'j',notice_id:ID,order_id:ORDER,event_type:'pickup_reminder',
  message:'Il ritiro del tuo ordine è previsto tra circa 5 minuti. Saldo da pagare: € 1,20.'});
 assert.equal(reminder.title,'Ritiro tra poco');
 assert.doesNotMatch(reminder.body,/€/);
 assert.equal(reminder.url,'?avviso='+ID+'#orders');
 assert.equal(reminder.tag,'breakapp-order-'+ORDER);
 assert.equal(reminder.urgent,true);
 // Only an amount: fall back to a neutral sentence, never an empty push.
 assert.equal(notificationSummary({job_id:'j',event_type:'payment_issue',message:'€ 4,50.'}).body,'Il tuo pagamento ha un aggiornamento.');
 const group=notificationSummary({job_id:'j',notice_id:ID,group_id:ORDER,event_type:'group_confirmed',message:'Ordine di gruppo confermato.'});
 assert.equal(group.url,'?avviso='+ID+'#groups');assert.equal(group.tag,'breakapp-group-'+ORDER);
 assert.equal(notificationSummary({job_id:'j',notice_id:'not-a-uuid',event_type:'school_announcement',message:'Domani bar chiuso.'}).url,'#avvisi');
});

test('inbox markup, worker and dispatcher stay wired together',()=>{
 const html=read('index.html');
 for(const id of ['notifications-mark-all','notifications-device-prompt-button','notifications-push','notifications-push-disable','push-offer-accept','push-offer-dismiss'])
  assert.match(html,new RegExp('id="'+id+'"'),id);
 assert.match(html,/id="notifications-device-state"[^>]*role="status"/);
 assert.doesNotMatch(html,/♧/);
 assert.doesNotMatch(html,/Salva preferenze/,'preferences save on change');
 const controller=read('src/js/features/notifications/notifications.js');
 assert.match(controller,/if\(!\('serviceWorker' in navigator\)\)return null/);
 assert.match(controller,/breakapp:open-notice/);
 assert.match(controller,/if\(!row\|\|isRoutineNotice\(row\)\)return/);
 assert.match(controller,/if\(pushActive\|\|/,'no duplicate system notice when push is active');
 const worker=read('public/sw.js');
 assert.match(worker,/postMessage\(\{type:'breakapp:open-notice'/);
 assert.match(worker,/TAG\.test\(value\.tag\)/);
 assert.match(worker,/icon-192\.png/);
 const dispatcher=read('supabase/functions/push-dispatch/index.ts');
 assert.match(dispatcher,/notificationSummary\(job\)/);
 assert.match(dispatcher,/urgency:urgent\?'high':'normal'/);
 const orders=read('src/js/features/orders/orders.js');
 assert.match(orders,/breakapp:order-placed/);
 assert.match(orders,/box\.dataset\.orderId=o\.id/);
});
