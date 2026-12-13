import test from 'node:test';
import assert from 'node:assert/strict';
import {pingSupabase} from '../../scripts/supabase-keepalive.mjs';

const base={url:'https://example.supabase.co',key:'sb_publishable_test'};
const reply=(status,body)=>async(url,init)=>{
  assert.equal(new URL(url).pathname,'/rest/v1/schools');
  assert.equal(init.headers.apikey,'sb_publishable_test');
  return new Response(JSON.stringify(body),{status});
};
test('keepalive passes when the database answers with an active school',async()=>{
  const result=await pingSupabase({...base,fetchImpl:reply(200,[{id:'x'}])});
  assert.equal(result.ok,true);
});
test('keepalive fails when the project is paused or unreachable',async()=>{
  await assert.rejects(pingSupabase({...base,fetchImpl:reply(540,{})}),/HTTP 540/);
});
test('keepalive fails when no active school is visible',async()=>{
  await assert.rejects(pingSupabase({...base,fetchImpl:reply(200,[])}),/no active school/);
});
test('keepalive refuses to run without configuration',async()=>{
  await assert.rejects(pingSupabase({url:'',key:''}),/required/);
});
