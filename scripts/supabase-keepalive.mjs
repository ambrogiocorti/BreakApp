// Keeps the Supabase Free project awake and tells us when it is not reachable.
// Supabase pauses a Free project after 7 days without database activity: a
// paused project means no login and no orders until someone restores it by hand.
// This makes one real, read-only database query with the PUBLIC publishable key
// (the same anonymous read the login page does to list schools for guests).
// It never uses secrets and never writes.
import {pathToFileURL} from 'node:url';

export async function pingSupabase({
  url=process.env.SUPABASE_URL,
  key=process.env.SUPABASE_PUBLISHABLE_KEY,
  fetchImpl=globalThis.fetch,
  timeoutMs=20000
}={}){
  if(!url||!key)throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required');
  const base=new URL(url);
  if(base.protocol!=='https:')throw new Error('Supabase URL must use HTTPS');
  const query=new URL('/rest/v1/schools?select=id&is_active=eq.true&limit=1',base);
  const start=Date.now();
  const response=await fetchImpl(query,{headers:{apikey:key,Accept:'application/json'},
    signal:AbortSignal.timeout(timeoutMs)});
  if(response.status!==200)
    throw new Error(`Database query returned HTTP ${response.status} (project paused or unreachable?)`);
  const rows=await response.json();
  if(!Array.isArray(rows))throw new Error('Database query did not return a list');
  if(rows.length===0)throw new Error('Database is awake but no active school is visible');
  return {ok:true,active_school_visible:true,elapsed_ms:Date.now()-start};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  pingSupabase().then(data=>console.log(JSON.stringify(data)))
    .catch(error=>{console.error('Supabase keepalive failed:',error.message);process.exitCode=1;});
}
