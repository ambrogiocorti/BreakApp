// Cassa veloce (13/12/2026): incasso in un tocco, niente prelievi manuali.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {INCOME_REASON,quickAmounts,closeDifference,CLOSE_REASONS,entryLabel} from '../../src/js/features/operations/cash-logic.js';
const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

test('the automatic income reason satisfies the server minimum of 10 characters',()=>{
  assert.ok(INCOME_REASON.length>=10&&INCOME_REASON.length<=500);
  for(const reason of CLOSE_REASONS)assert.ok(reason.length>=10,reason);
});

test('quick amounts come only from the cashier own real counter incomes, most used first',()=>{
  const e=(cents,actor='me',kind='deposit')=>({kind,amount_cents:cents,actor_id:actor});
  assert.deepEqual(quickAmounts([e(150),e(250),e(150),e(100),e(150),e(250),e(80),e(90)],'me'),[150,250,80,90]);
  assert.deepEqual(quickAmounts([e(300,'other'),e(520,'me','receipt'),e(-180,'me','withdrawal')],'me'),[]);
  assert.deepEqual(quickAmounts(null,'me'),[]);
});

test('closing difference is null until something is typed',()=>{
  assert.equal(closeDifference(7340,null),null);
  assert.equal(closeDifference(7340,7340),0);
  assert.equal(closeDifference(7340,7000),-340);
});

test('ledger labels: cash refunds show as «Uscita», not as a manual withdrawal',()=>{
  assert.equal(entryLabel('withdrawal'),'Uscita');
  assert.equal(entryLabel('deposit'),'Incasso al banco');
});

test('cash page has no manual withdrawal form and a one-tap income form',()=>{
  const html=read('index.html');
  assert.doesNotMatch(html,/cash-movement-form|value="withdrawal"|Prelievo/);
  assert.match(html,/<form id="cash-income-form"/);
  assert.match(html,/id="cash-income-amount"[^>]*inputmode="decimal"/);
  assert.match(html,/id="cash-income-undo"/);
  const js=read('src/js/features/operations/cash.js');
  assert.doesNotMatch(js,/'withdrawal'/);
  // L'incasso passa dalla stessa RPC del server, con l'annullamento di 3 secondi del banco.
  assert.match(js,/operate\('deposit',job\.cents,INCOME_REASON,job\.session,job\.key\)/);
  assert.match(js,/setTimeout\(commitIncome,UNDO_MS\)/);
  // La chiusura resta immutabile e confermata.
  assert.match(js,/confirmDialog\('Chiudi la cassa con /);
});
