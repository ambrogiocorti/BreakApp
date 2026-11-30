import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingStart} from '../../src/js/features/orders/booking-flow.js';

const w=(id)=>({id,service_date:'2026-11-30',starts_at:'10:00:00'});

test('una sola fascia: si salta la scelta e si preseleziona quella fascia',()=>{
 const r=bookingStart([w('a')],'');
 assert.equal(r.skipSlotStep,true);
 assert.equal(r.slotId,'a');
});

test('più fasce: non si salta, ma si preseleziona la più vicina (la prima)',()=>{
 const r=bookingStart([w('a'),w('b'),w('c')],'');
 assert.equal(r.skipSlotStep,false);
 assert.equal(r.slotId,'a');
});

test('una scelta già valida dell’utente viene mantenuta',()=>{
 const r=bookingStart([w('a'),w('b')],'b');
 assert.equal(r.slotId,'b');
 assert.equal(r.skipSlotStep,false);
});

test('una scelta non più valida viene sostituita con la prima fascia',()=>{
 const r=bookingStart([w('a'),w('b')],'z');
 assert.equal(r.slotId,'a');
});

test('nessuna fascia: nessun salto e nessuna preselezione inventata',()=>{
 const r=bookingStart([],'x');
 assert.equal(r.skipSlotStep,false);
 assert.equal(r.slotId,'x');
});

test('voci senza id vengono ignorate',()=>{
 const r=bookingStart([{service_date:'2026-11-30'},w('a')],'');
 assert.equal(r.skipSlotStep,true);
 assert.equal(r.slotId,'a');
});
