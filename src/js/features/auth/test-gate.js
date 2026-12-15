// Versione generale usata solo per le prove del Super Admin.
// Con VITE_TEST_ONLY=on chi apre questa versione vede soltanto una pagina
// bloccata, senza rimandi a nessuna scuola: ogni scuola ha il proprio indirizzo
// (es. /BreakApp/itsos/). Passano soltanto:
// - chi è collegato come Super Admin;
// - chi apre la pagina con ?prova, per poter accedere come Super Admin.
// Non è un controllo di sicurezza: i dati restano protetti dal server.
const FLAG='breakapp-test-gate';
const AUTH_RETURN=/[?&](code|error|error_description)=|#(access_token|error)=/;

export function shouldPassGate({search='',hash='',flagged=false}={}){
  return flagged||/[?&]prova\b/.test(search)||AUTH_RETURN.test(search+hash);
}

export function blockPage(doc=document){
  doc.title='Pagina non disponibile';
  const main=doc.createElement('main');
  main.className='blocked-page';
  const title=doc.createElement('h1');
  title.textContent='Pagina non disponibile';
  const text=doc.createElement('p');
  text.textContent='Questo indirizzo non è attivo. Usa il link che ti ha dato la tua scuola.';
  main.append(title,text);
  // Il resto della pagina resta nel DOM ma non si vede (CSS su data-blocked):
  // così gli altri moduli non vanno in errore e nulla è utilizzabile.
  doc.body.append(main);
  delete doc.body.dataset.gate;
  doc.body.dataset.blocked='true';
}

export function startTestGate(client,enabled,win=window){
  if(!enabled)return;
  let blocked=false;
  const block=()=>{if(!blocked){blocked=true;blockPage(win.document);}};
  let flagged=false;
  try{
    if(/[?&]prova\b/.test(win.location.search))win.sessionStorage.setItem(FLAG,'1');
    flagged=win.sessionStorage.getItem(FLAG)==='1';
  }catch{/* storage non disponibile: vale solo ?prova */}
  const pass=shouldPassGate({search:win.location.search,hash:win.location.hash,flagged});
  // Nessuna attesa di rete: chi non deve passare non vede nemmeno la pagina di accesso.
  if(!pass){block();return;}
  delete win.document.body.dataset.gate;
  if(!client)return;
  let checked=null;
  async function check(user){
    if(!user||checked===user.id)return;
    checked=user.id;
    const {data,error}=await client.rpc('has_current_platform_admin_role');
    if(error||data!==true)block();
  }
  void client.auth.getSession().then(({data})=>check(data?.session?.user)).catch(()=>{});
  client.auth.onAuthStateChange((_event,session)=>{void check(session?.user);});
}
