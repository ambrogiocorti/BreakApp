// Ordini di gruppo nel banco, insieme agli altri (decisione del 13/12/2026).
// Le regole del gruppo restano quelle del server: ritiro unico dal
// coordinatore dopo la scansione del suo QR (valida 10 minuti), saldo a zero
// prima della consegna, nessuna consegna parziale.
import { formatEuro } from '../catalog/utils.js';
import { counterDueCents } from './counter-discount.js';
import { counterError } from './counter-flow.js';

export const GROUP_ACTIVE=Object.freeze(['confirmed','preparing','ready']);
export const isGroupTicket=o=>o?.kind==='group';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Codice del QR del coordinatore («breakapp:group:<uuid>» o il solo uuid).
export function parseGroupToken(text){
  const raw=String(text||'').trim().replace(/^breakapp:group:/i,'');
  return UUID.test(raw)?raw.toLowerCase():null;
}

// Riga del banco costruita dai dati reali del gruppo: stessi campi di un
// ordine singolo, cosi' fasce, ricerca e «Da preparare» lo contano.
export function groupTicket(summary,details,window){
  const due=Number(details?.due_cents??summary?.total_cents??0);
  return {
    kind:'group',id:'group:'+summary.id,group_order_id:summary.id,
    title:String(summary.title||'Gruppo'),display_no:'',
    school_id:details?.school_id||summary.school_id||null,bar_id:details?.bar_id||null,
    status:details?.status||summary.status,
    payment_status:due>0?'due':'paid',
    total_cents:Number(details?.total_cents??summary.total_cents??0),
    due_cents:due,counter_due_cents:details?.counter_due_cents,counter_discount_bps:details?.counter_discount_bps,
    pickup_windows:window||null,
    order_items:(details?.lines||[]).map(l=>({product_name:l.name,quantity:Number(l.quantity)})),
    created_at:summary.created_at
  };
}

// Il QR e' stato letto da questo dispositivo e la presa in carico vale ancora.
export function scanValid(leaseUntil,now=Date.now()){
  const until=Date.parse(leaseUntil||'');
  return Number.isFinite(until)&&until>now;
}

// Pulsanti del biglietto di gruppo. Senza QR letto si puo' solo preparare.
export function groupTicketActions(group,{scanned=false}={}){
  const actions=[];
  if(!GROUP_ACTIVE.includes(group.status))return actions;
  if(!scanned){
    actions.push({key:'group-scan',label:'Scansiona il QR del coordinatore',primary:true});
  }else if(Number(group.due_cents)>0){
    const cents=counterDueCents(group);
    actions.push({key:'group-cash',method:'cash',label:'Contanti '+formatEuro(cents),cents,primary:true});
    actions.push({key:'group-pos',method:'external_pos',label:'POS',cents});
  }else{
    actions.push({key:'group-deliver',method:null,label:'Consegna al coordinatore',primary:true});
  }
  if(group.status!=='ready')actions.push({key:'group-ready',label:'Pronto',small:true});
  return actions;
}

export function groupPendingText(group,action){
  const name='Gruppo «'+group.title+'»';
  if(action.key==='group-cash')return `${name}: incassati ${formatEuro(action.cents)} in contanti e consegnato`;
  if(action.key==='group-pos')return `${name}: incassati ${formatEuro(action.cents)} con il POS e consegnato`;
  if(action.key==='group-deliver')return `${name}: consegnato al coordinatore`;
  return `${name}: ${action.label.toLowerCase()}`;
}

const GROUP_ERRORS=[
  [/scansione qr scaduta|non pronto/i,'Il QR del coordinatore è scaduto: scansionalo di nuovo.'],
  [/saldo residuo|importo incoerente/i,'Manca ancora una parte da pagare: aggiorna e riprova.'],
  [/altro barista/i,'Questo gruppo lo sta servendo un altro barista.'],
  [/non ritirabile/i,'Questo gruppo non si può più ritirare.']
];
export function groupCounterError(error){
  const text=String(error?.message||error||'');
  for(const [pattern,message] of GROUP_ERRORS)if(pattern.test(text))return message;
  return counterError(error);
}

const keys=new Map();
function requestKey(id,method){
  const k=id+':'+method;
  if(!keys.has(k))keys.set(k,crypto.randomUUID());
  return keys.get(k);
}

// Un tocco: pronto se serve, incasso (se c'e' da pagare), consegna unica.
export async function groupHandOver(client,group,method){
  const id=group.group_order_id;
  if(group.status!=='ready'){
    const ready=await client.rpc('advance_group_order',{p_group_order_id:id,p_next:'ready'});
    if(ready.error&&!/transizione/i.test(ready.error.message||''))return {ok:false,message:groupCounterError(ready.error)};
  }
  if(method){
    const paid=await client.rpc('record_group_counter_payment',{p_group_order_id:id,p_method:method,p_request_key:requestKey(id,method)});
    if(paid.error&&!/già saldato|saldo già/i.test(paid.error.message||''))return {ok:false,message:groupCounterError(paid.error)};
    keys.delete(id+':'+method);
  }
  const delivered=await client.rpc('deliver_group_order',{p_group_order_id:id});
  if(delivered.error)return {ok:false,message:(method?'Incasso registrato, consegna no: ':'')+groupCounterError(delivered.error)};
  return {ok:true,note:'Gruppo «'+group.title+'» consegnato. Batti lo scontrino.'};
}
