// Versione generale usata solo per le prove del Super Admin.
// Con VITE_TEST_ONLY_REDIRECT impostata, chi apre questa versione viene
// mandato all'indirizzo della scuola (es. /BreakApp/itsos/), tranne:
// - chi è collegato come Super Admin;
// - chi apre la pagina con ?prova (per poter accedere come Super Admin).
// Non è un controllo di sicurezza: i dati restano protetti dal server.
const FLAG='breakapp-test-gate';
const AUTH_RETURN=/[?&](code|error|error_description)=|#(access_token|error|guest)=/;

export function shouldPassGate({search='',hash='',flagged=false}={}){
  return flagged||/[?&]prova\b/.test(search)||AUTH_RETURN.test(search+hash);
}

export function startTestGate(client,target,win=window){
  if(!target)return;
  const go=()=>win.location.replace(new URL(target,win.location.origin).href);
  let flagged=false;
  try{
    if(/[?&]prova\b/.test(win.location.search))win.sessionStorage.setItem(FLAG,'1');
    flagged=win.sessionStorage.getItem(FLAG)==='1';
  }catch{/* storage non disponibile: vale solo ?prova */}
  const pass=shouldPassGate({search:win.location.search,hash:win.location.hash,flagged});
  if(!client){if(!pass)go();return;}
  let checked=null;
  async function check(session){
    const user=session?.user;
    if(!user){if(!pass)go();return;}
    if(checked===user.id)return;
    checked=user.id;
    const {data,error}=await client.rpc('has_current_platform_admin_role');
    if(error||data!==true)go();
  }
  void client.auth.getSession().then(({data})=>check(data?.session)).catch(()=>{if(!pass)go();});
  client.auth.onAuthStateChange((_event,session)=>{if(session?.user)void check(session);});
}
