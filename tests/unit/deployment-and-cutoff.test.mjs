import test from 'node:test';
import assert from 'node:assert/strict';
import {readDeploymentConfig} from '../../src/js/core/config.js';
import {sameDayClosed,isBookableWindow,cutoffLabel} from '../../src/js/core/pickup-time.js';

test('default installation keeps every school and every external login',()=>{
  const c=readDeploymentConfig({});
  assert.equal(c.schoolId,null);
  assert.deepEqual(c.providers,{google:true,azure:true});
  assert.equal(c.onlinePayments,true);
});
test('ITSOS installation: one school, Microsoft only',()=>{
  const c=readDeploymentConfig({VITE_SCHOOL_ID:'92E1B26A-A495-4E29-B898-69B3432BD993',VITE_SCHOOL_NAME:'ITSOS Marie Curie',VITE_AUTH_PROVIDERS:'microsoft',VITE_ONLINE_PAYMENTS:'off'});
  assert.equal(c.onlinePayments,false);
  assert.equal(c.schoolId,'92e1b26a-a495-4e29-b898-69b3432bd993');
  assert.equal(c.schoolName,'ITSOS Marie Curie');
  assert.deepEqual(c.providers,{google:false,azure:true});
});
test('an invalid school id is ignored, not half-applied',()=>{
  assert.equal(readDeploymentConfig({VITE_SCHOOL_ID:'itsos'}).schoolId,null);
  assert.deepEqual(readDeploymentConfig({VITE_AUTH_PROVIDERS:''}).providers,{google:false,azure:false});
});

// 15 Dec 2026 07:30 and 08:30 in Rome (UTC+1).
const before=new Date('2026-12-15T06:30:00Z'),after=new Date('2026-12-15T07:30:00Z');
const today={service_date:'2026-12-15',starts_at:'09:40:00'},tomorrow={service_date:'2026-12-16',starts_at:'09:40:00'};
test('same-day cutoff closes only today, only after the chosen time',()=>{
  assert.equal(sameDayClosed(today,'08:00:00',before),false);
  assert.equal(sameDayClosed(today,'08:00:00',after),true);
  assert.equal(sameDayClosed(tomorrow,'08:00:00',after),false);
  assert.equal(isBookableWindow(today,'08:00:00',after),false);
  assert.equal(isBookableWindow(tomorrow,'08:00:00',after),true);
});
test('schools without the rule book as before',()=>{
  assert.equal(isBookableWindow(today,null,after),true);
  assert.equal(cutoffLabel('08:00:00'),'8:00');
});

import {shouldPassGate,startTestGate} from '../../src/js/features/auth/test-gate.js';
test('general version: only ?prova, a login return or a saved flag let the page open',()=>{
  assert.equal(shouldPassGate({search:'',hash:'#menu'}),false);
  assert.equal(shouldPassGate({search:'?prova'}),true);
  assert.equal(shouldPassGate({search:'?code=abc'}),true);
  assert.equal(shouldPassGate({hash:'#guest=xyz'}),false);
  for(const search of ['?','?p','?pr','?pro','?prov','?provaa','?xprova','?prova2'])
    assert.equal(shouldPassGate({search}),false,search);
  assert.equal(shouldPassGate({search:'?prova='}),true);
  assert.equal(readDeploymentConfig({VITE_TEST_ONLY:'on'}).testOnly,true);
  assert.equal(readDeploymentConfig({}).testOnly,false);
});
function fakeWindow(search=''){
  const store=new Map();
  const body={dataset:{gate:'pending'},children:[],append(...n){this.children.push(...n);}};
  const document={title:'BreakApp',body,createElement:()=>({append(){},textContent:'',className:''})};
  return {document,location:{search,hash:''},sessionStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
}
function fakeClient(session,admin){
  return {auth:{getSession:async()=>({data:{session}}),onAuthStateChange(){}},rpc:async()=>({data:admin,error:null})};
}
const tick=()=>new Promise(r=>setTimeout(r,0));
test('a tab that opened ?prova before is still blocked without it',async()=>{
  const w=fakeWindow('');
  w.sessionStorage.setItem('breakapp-test-gate','1');
  startTestGate(fakeClient(null,false),true,w);
  await tick();
  assert.equal(w.document.title,'Pagina non disponibile');
  assert.equal(w.sessionStorage.getItem('breakapp-test-gate'),null);
});
test('visitors and students see a blocked page, no redirect; the Super Admin gets in',async()=>{
  for(const [session,admin,search,blocked] of [
    [null,false,'',true],
    [{user:{id:'s'}},false,'',true],
    [null,false,'?prova',false],
    [{user:{id:'s'}},false,'?prova',true],
    [{user:{id:'a'}},true,'?prova',false]]){
    const w=fakeWindow(search);
    startTestGate(fakeClient(session,admin),true,w);
    await tick();await tick();
    assert.equal(w.document.title==='Pagina non disponibile',blocked,JSON.stringify({session,admin,search}));
    assert.equal(w.document.body.dataset.gate,undefined);
    assert.equal(w.document.body.dataset.blocked==='true',blocked);
  }
});
