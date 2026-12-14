// Cassa del bar. Per il Barista conta una cosa sola: segnare un incasso in
// contanti in un tocco. Il prelievo manuale non c'e' piu' (decisione del
// 13/12/2026): i contanti dati indietro con i rimborsi restano registrati da
// soli dal banco. Le regole del server (turno per operatore e bar, chiusura
// immutabile, motivo per le differenze, rettifiche Admin con 2FA) non cambiano.
import {confirmDialog} from '../../core/dialog.js';
import {parseEuroToCents} from '../catalog/utils.js';
import {UNDO_MS} from '../orders/counter-flow.js';
import {INCOME_REASON,quickAmounts,closeDifference,CLOSE_REASONS,entryLabel} from './cash-logic.js';
const $=id=>document.getElementById(id);
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;};
const money=cents=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(Number(cents)/100);
const time=iso=>new Date(iso).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'});
export function initializeCashWorkspace(client,terminal){
 if(!client)return;
 let ctx=null,actor=null,snapshot=null,bars=[],epoch=0,busy=false,pending=null;
 const panel=$('cash-workspace'),bar=$('cash-bar'),feedback=$('cash-feedback');
 const incomeForm=$('cash-income-form'),incomeInput=$('cash-income-amount');
 const say=(message,error=false)=>{feedback.textContent=message;feedback.dataset.type=error?'error':'information';};
 const current=()=>(snapshot?.sessions||[]).find(s=>s.bar_id===bar.value&&s.actor_id===actor&&!s.closed_at);
 async function persist(){if(snapshot)await terminal?.cacheSnapshot({...snapshot,bars});}
 function renderClose(){
  const session=current();if(!session)return;
  const raw=$('cash-counted').value.trim();
  let counted=null;try{counted=raw?parseEuroToCents(raw):null;}catch{counted=null;}
  const diff=closeDifference(session.current_expected_cents,counted);
  const out=$('cash-close-diff');
  out.textContent=diff===null?'Attesi '+money(session.current_expected_cents)+'.'
   :diff===0?'Torna giusto: '+money(session.current_expected_cents)+'.'
   :'Attesi '+money(session.current_expected_cents)+' · '+(diff<0?'mancano ':'avanzano ')+money(Math.abs(diff))+'.';
  out.dataset.state=diff===null?'':diff===0?'ok':'diff';
  const why=$('cash-close-why');why.hidden=!diff;
  $('cash-close-reason').required=Boolean(diff);$('cash-close-reason').minLength=diff?10:0;
 }
 function render(){
  const session=current(),admin=ctx?.role==='school_admin',barista=ctx?.role==='bartender';
  $('cash-bar-field').hidden=bars.length<2;
  $('cash-open-form').hidden=!barista||Boolean(session);
  $('cash-till').hidden=!barista||!session;
  $('cash-adjust-form').hidden=!admin;
  if(session){
   $('cash-expected').textContent=money(session.current_expected_cents);
   $('cash-since').textContent='Aperta alle '+time(session.opened_at)+' · fondo '+money(session.opening_cents);
   renderClose();
  }
  $('cash-unassigned').textContent=Number(snapshot?.unassigned_cents)
   ?'Incassi fatti a cassa chiusa: '+money(snapshot.unassigned_cents)+'. Tienine conto quando conti i contanti.':'';
  const quick=$('cash-quick');quick.replaceChildren();
  for(const cents of quickAmounts(snapshot?.entries,actor)){
   const chip=el('button',money(cents),'button button-outline cash-chip');chip.type='button';
   chip.setAttribute('aria-label','Registra '+money(cents));
   chip.addEventListener('click',()=>startIncome(cents));quick.append(chip);
  }
  const history=$('cash-history'),select=$('cash-adjust-session');history.replaceChildren();select.replaceChildren();
  for(const s of snapshot?.sessions||[]){
   const row=el('article','','pilot-card');
   row.append(el('strong',(s.closed_at?'Chiusa':'Aperta')+' · '+new Date(s.opened_at).toLocaleString('it-IT',{dateStyle:'short',timeStyle:'short'})),
    el('p','Fondo '+money(s.opening_cents)));
   if(s.closed_at){
    row.append(el('p','Attesi '+money(s.expected_cents)+' · Contati '+money(s.counted_cents)+
     ' · Differenza '+money(Number(s.counted_cents)-Number(s.expected_cents))));
    if(s.closing_reason)row.append(el('p',s.closing_reason));
    if(Number(s.adjustments_cents))row.append(el('p','Rettifiche successive: '+money(s.adjustments_cents)+'. Chiusura originale conservata.'));
    select.add(new Option(s.id.slice(0,8)+' · '+new Date(s.closed_at).toLocaleString('it-IT'),s.id));
   }
   history.append(row);
  }
  if(!history.children.length)history.append(el('p','Ancora nessun turno.'));
  const entries=$('cash-entries');entries.replaceChildren();
  for(const item of (snapshot?.entries||[]).slice(0,100)){
   const reason=item.reason&&item.reason!==INCOME_REASON?' · '+item.reason:'';
   entries.append(el('p',new Date(item.created_at).toLocaleString('it-IT',{dateStyle:'short',timeStyle:'short'})+' · '+
    entryLabel(item.kind)+' '+money(Math.abs(Number(item.amount_cents)))+reason));
  }
  if(!entries.children.length)entries.append(el('p','Ancora nessun movimento.'));
 }
 async function refresh(){
  if(!ctx?.schoolId)return;
  const token=++epoch,school=ctx.schoolId;
  if(!navigator.onLine||await terminal?.hasPending()){
   const cached=terminal?.getSnapshot();
   if(cached?.school_id===school){snapshot=structuredClone(cached);bars=cached.bars||bars;}
   render();say('Senza rete: uso i dati salvati sul dispositivo.');return;
  }
  const {data,error}=await client.rpc('cash_workspace',{p_school:school});
  if(token!==epoch||ctx?.schoolId!==school)return;
  if(error){say('Cassa non aggiornata: riprova.',true);return;}
  snapshot={...data,school_id:school};await persist();render();
  if(feedback.dataset.type==='error')say('');
 }
 // Esegue l'operazione sul server, o nella coda cifrata se non c'e' rete.
 async function operate(action,amount,reason,sessionId,key){
  if(navigator.onLine&&!await terminal?.hasPending()){
   const {error}=await client.rpc('record_cash_operation',{p_bar:bar.value,p_session:sessionId,
    p_action:action,p_amount:amount,p_reason:reason,p_key:key});
   if(error)throw error;
   if(action==='deposit'){const row=current();if(row)row.current_expected_cents=Number(row.current_expected_cents)+amount;render();}
   void refresh();return;
  }
  if(ctx.role!=='bartender'||!terminal?.isUnlocked())throw Error('Senza rete: sblocca prima il dispositivo con il PIN, dalla sezione Offline.');
  const row=current();
  if(action==='open'&&row)throw Error('La cassa è già aperta.');
  if(action!=='open'&&(!row||row.id!==sessionId))throw Error('Cassa non trovata su questo dispositivo.');
  await terminal.queueShift({bar_id:bar.value,session_id:sessionId,action,amount_cents:amount,reason,request_key:key});
  snapshot||={school_id:ctx.schoolId,sessions:[],entries:[],unassigned_cents:0};
  if(action==='open')snapshot.sessions.unshift({id:sessionId,bar_id:bar.value,actor_id:actor,
   opening_cents:amount,current_expected_cents:amount,opened_at:new Date().toISOString(),closed_at:null});
  else if(action==='close')Object.assign(row,{closed_at:new Date().toISOString(),expected_cents:row.current_expected_cents,
   counted_cents:amount,closing_reason:reason});
  else{row.current_expected_cents=Number(row.current_expected_cents)+amount;
   snapshot.entries.unshift({created_at:new Date().toISOString(),kind:action,amount_cents:amount,reason,actor_id:actor});}
  await persist();render();say('Salvato sul dispositivo: si invia appena torna la rete.');
 }
 // Incasso in un tocco: parte dopo UNDO_MS, salvo «Annulla». Un nuovo
 // incasso fa partire subito quello in attesa, cosi' la cassiera non aspetta.
 function startIncome(cents){
  const session=current();
  if(!session||!(cents>0))return;
  if(pending)commitIncome();
  const key=crypto.randomUUID();
  pending={cents,session:session.id,key,timer:setTimeout(commitIncome,UNDO_MS)};
  $('cash-income-pending-text').textContent='+'+money(cents)+' in cassa';
  const box=$('cash-income-pending');box.hidden=true;void box.offsetWidth;box.hidden=false;
  box.style.setProperty('--undo-ms',UNDO_MS+'ms');
  incomeInput.value='';incomeInput.focus({preventScroll:true});
 }
 function commitIncome(){
  const job=pending;if(!job)return;
  clearTimeout(job.timer);pending=null;$('cash-income-pending').hidden=true;
  operate('deposit',job.cents,INCOME_REASON,job.session,job.key)
   .then(()=>{if(feedback.dataset.type==='error')say('');})
   .catch(error=>say('Incasso di '+money(job.cents)+' non registrato: '+(error?.message||'riprova.'),true));
 }
 $('cash-income-undo').addEventListener('click',()=>{
  if(!pending)return;clearTimeout(pending.timer);pending=null;
  $('cash-income-pending').hidden=true;say('Incasso annullato.');incomeInput.focus({preventScroll:true});
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden)commitIncome();});
 incomeForm.addEventListener('submit',event=>{
  event.preventDefault();
  try{
   const cents=parseEuroToCents(incomeInput.value.trim());
   if(!(cents>0))throw Error();
   startIncome(cents);
  }catch{say('Scrivi l’importo, per esempio 2,50.',true);incomeInput.focus();}
 });
 $('cash-open-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget;
  if(busy||!ctx?.verified||!bar.value||!form.reportValidity())return;
  busy=true;form.querySelector('button[type=submit]').disabled=true;
  try{
   form.dataset.sessionId||=crypto.randomUUID();form.dataset.requestKey||=crypto.randomUUID();
   await operate('open',parseEuroToCents($('cash-opening').value.trim()||'0'),'',form.dataset.sessionId,form.dataset.requestKey);
   delete form.dataset.sessionId;delete form.dataset.requestKey;$('cash-opening').value='0,00';
   say('Cassa aperta.');
  }catch(error){say('Cassa non aperta: '+(error?.message||'riprova.'),true);}
  finally{busy=false;form.querySelector('button[type=submit]').disabled=false;}
 });
 $('cash-open-form').addEventListener('input',e=>{delete e.currentTarget.dataset.requestKey;delete e.currentTarget.dataset.sessionId;});
 for(const text of CLOSE_REASONS){
  const chip=el('button',text,'button button-outline button-small cash-chip');chip.type='button';
  chip.addEventListener('click',()=>{$('cash-close-reason').value=text;});
  $('cash-close-chips').append(chip);
 }
 $('cash-counted').addEventListener('input',renderClose);
 $('cash-close-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget;
  if(busy||!form.reportValidity())return;
  const session=current();if(!session)return;
  let counted;try{counted=parseEuroToCents($('cash-counted').value.trim());}catch{say('Scrivi i contanti contati, per esempio 120,50.',true);return;}
  if(!await confirmDialog('Chiudi la cassa con '+money(counted)+' contati? Dopo non si può modificare.'))return;
  commitIncome();
  busy=true;form.querySelector('button[type=submit]').disabled=true;
  try{
   form.dataset.requestKey||=crypto.randomUUID();
   await operate('close',counted,$('cash-close-reason').value.trim(),session.id,form.dataset.requestKey);
   form.reset();delete form.dataset.requestKey;$('cash-close-panel').open=false;say('Cassa chiusa.');
  }catch(error){say('Cassa non chiusa: '+(error?.message||'riprova.'),true);}
  finally{busy=false;form.querySelector('button[type=submit]').disabled=false;}
 });
 $('cash-close-form').addEventListener('input',e=>{if(e.target.id!=='cash-close-reason')delete e.currentTarget.dataset.requestKey;});
 $('cash-adjust-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget;
  if(busy||!form.reportValidity())return;
  if(!navigator.onLine){say('Le rettifiche si fanno solo online.',true);return;}
  busy=true;form.querySelector('button[type=submit]').disabled=true;
  try{
   const raw=$('cash-adjust-amount').value.trim();
   const amount=(raw.startsWith('-')?-1:1)*parseEuroToCents(raw.replace(/^-/,''));
   form.dataset.requestKey||=crypto.randomUUID();
   const {error}=await client.rpc('record_cash_operation',{p_bar:bar.value,p_session:$('cash-adjust-session').value,
    p_action:'adjustment',p_amount:amount,p_reason:$('cash-adjust-reason').value.trim(),p_key:form.dataset.requestKey});
   if(error)throw error;
   form.reset();delete form.dataset.requestKey;say('Rettifica registrata.');await refresh();
  }catch(error){say(error?.message||'Rettifica non registrata.',true);}
  finally{busy=false;form.querySelector('button[type=submit]').disabled=false;}
 });
 $('cash-adjust-form').addEventListener('input',e=>{delete e.currentTarget.dataset.requestKey;});
 bar.addEventListener('change',render);$('cash-refresh').addEventListener('click',()=>void refresh());
 window.addEventListener('breakapp:cash-refresh',()=>void refresh());
 window.addEventListener('breakapp:route-changed',event=>{
  if(event.detail?.route==='cash-workspace'&&current()&&matchMedia('(pointer: fine)').matches)
   setTimeout(()=>incomeInput.focus({preventScroll:true}),0);
 });
 window.addEventListener('breakapp:offline-vault-state',()=>{
  if(!terminal?.isUnlocked())return;
  const cached=terminal.getSnapshot();
  if(cached?.school_id===ctx?.schoolId){snapshot=structuredClone(cached);bars=cached.bars||bars;
   if(!bar.options.length)for(const b of bars)bar.add(new Option(b.name,b.id));render();}
  else void persist();
 });
 window.addEventListener('breakapp:cash-recorded',event=>{
  const row=snapshot?.sessions?.find(s=>s.id===event.detail.sessionId);
  if(row){row.current_expected_cents=Number(row.current_expected_cents)+event.detail.amount;
   void persist().then(render).catch(()=>say('Controlla i dati salvati sul dispositivo prima di chiudere la cassa.',true));}
 });
 window.addEventListener('breakapp:workspace-context',async event=>{
  epoch++;ctx=event.detail;snapshot=null;bars=[];actor=null;bar.replaceChildren();render();
  panel.hidden=!ctx?.verified||!['school_admin','bartender'].includes(ctx.role);
  if(panel.hidden)return;
  const token=epoch,school=ctx.schoolId;
  const {data:session}=await client.auth.getSession();actor=session?.session?.user?.id;
  if(!navigator.onLine){render();return;}
  const {data,error}=await client.from('bars').select('id,name').eq('school_id',school).eq('is_active',true).order('name');
  if(token!==epoch)return;if(error){say('Bar non caricati: riprova.',true);return;}
  bars=data||[];for(const b of bars)bar.add(new Option(b.name,b.id));await refresh();
 });
 client.auth.onAuthStateChange((_e,session)=>{if(!session){epoch++;ctx=null;actor=null;snapshot=null;panel.hidden=true;
  if(pending){clearTimeout(pending.timer);pending=null;}
  $('cash-history').replaceChildren();$('cash-entries').replaceChildren();}});
}
