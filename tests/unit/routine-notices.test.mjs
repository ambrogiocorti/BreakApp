import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isRoutineNotice,usefulNotices} from '../../src/js/features/notifications/routine-notices.js';

const row=message=>({event_type:'order_status',message});

test('routine order notices are hidden, useful ones stay',()=>{
 for(const m of [
  'Ordine #20: stato aggiornato a delivered.',
  'Ordine #19: stato aggiornato a ready.',
  'Ordine confermato. Controlla in app la fascia di ritiro e il saldo.',
  'Rimborso richiesto: importi online in elaborazione ai pagatori originali; eventuali contanti devono essere restituiti fisicamente.',
  'Pagamento con carta annullato al banco: hai pagato direttamente al bar.'
 ,'Ordine annullato: Annullato dal cliente entro il termine. Eventuali rimborsi sono in elaborazione verso i pagatori originali.'
 ])assert.equal(isRoutineNotice(row(m)),true,m);
 for(const m of [
  'Ordine annullato: chiusura straordinaria. Eventuali rimborsi sono in elaborazione verso i pagatori originali.',
  'Non hai ritirato in tempo: il tuo ordine è passato alla fascia 11:40.',
  'Rimborso amministrativo richiesto: importi online in elaborazione.'
 ])assert.equal(isRoutineNotice(row(m)),false,m);
 assert.equal(isRoutineNotice({event_type:'group_confirmed',message:'Ordine confermato. Controlla in app'}),false);
 assert.deepEqual(usefulNotices([row('Ordine #1: stato aggiornato a ready.'),{event_type:'support_reply',message:'x'}]).length,1);
});

test('database stops creating routine notices',()=>{
 const live=readFileSync(new URL('../../supabase/migrations/20261130200000_quiet_routine_notices_live.sql',import.meta.url),'utf8');
 assert.match(live,/drop trigger if exists orders_notify_state on public\.orders/);
 assert.match(live,/p_kind='individual' and p_message like 'Ordine annullato: Annullato dal cliente%'/);
 const sql=readFileSync(new URL('../../supabase/migrations/20261114120000_quiet_routine_notices.sql',import.meta.url),'utf8');
 assert.match(sql,/drop trigger if exists orders_notify_state on public\.orders/);
 assert.match(sql,/drop trigger if exists individual_booking_notice on public\.orders/);
 assert.match(sql,/'Rimborso richiesto:%'/);
 assert.match(sql,/'Pagamento con carta annullato al banco%'/);
 const orders=readFileSync(new URL('../../src/js/features/orders/orders.js',import.meta.url),'utf8');
 assert.match(orders,/usefulNotices\(n\.data\)/);
 assert.match(orders,/\.is\('read_at',null\)/);
});

test('a refund made away from the counter tells the student what to do',()=>{
 const sql=readFileSync(new URL('../../supabase/migrations/20261201150000_refund_notice_off_counter.sql',import.meta.url),'utf8');
 assert.match(sql,/s\.actor_id = auth\.uid\(\) and s\.closed_at is null/,'counter = own open cash session');
 assert.match(sql,/passa al banco a ritirare i contanti/);
 assert.equal(isRoutineNotice(row('Il bar ti ha rimborsato un ordine già ritirato: passa al banco a ritirare i contanti. Importo: € 2,00.')),false);
});

test('a bar closure tells every student of the school once',()=>{
 const sql=readFileSync(new URL('../../supabase/migrations/20261201160000_closure_notice_to_students.sql',import.meta.url),'utf8');
 assert.match(sql,/'school_announcement'/,'uses the school notice category (push switch «Avvisi della scuola»)');
 assert.match(sql,/'closure:'\|\|v_id\|\|':'\|\|m\.user_id/,'one notice per closure and student');
 assert.match(sql,/n\.message like 'Ordine annullato: Chiusura straordinaria:%'/,'no second notice to who lost an order');
 assert.match(sql,/m\.user_id is distinct from auth\.uid\(\)/,'not to the person who closed the bar');
 assert.equal(isRoutineNotice({event_type:'school_announcement',message:'Oggi il bar è chiuso tutto il giorno: sciopero.'}),false);
});
