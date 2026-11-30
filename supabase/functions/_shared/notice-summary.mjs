// Shared by push-dispatch (Deno) and the unit tests (Node): plain JS, no deps.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Lock screen text: the real notice, without amounts. A sentence that names
// a sum of money stays in the app only (anyone can glance at a phone).
export function lockScreenText(message=''){
 const clean=String(message).replace(/\s+/g,' ').trim();
 const sentences=clean.match(/[^.!?]+[.!?]?/g)?.map(s=>s.trim()).filter(Boolean)||[];
 const safe=sentences.filter(s=>!/€|\beur(o|i)?\b|\d+[,.]\d{2}\b/i.test(s));
 let text=safe.join(' ');
 if(text.length>150)text=text.slice(0,147).replace(/\s+\S*$/,'')+'…';
 return text;
}
// Title, fallback body, section to open and a stable tag. Notices about the
// same order/group/ticket share one tag, so a newer one replaces the older
// one in the tray instead of stacking.
export function notificationSummary(job){
 const type=job.event_type||'';
 const pick=()=>{
  if(job.group_id||type.startsWith('group_'))return {title:'Il tuo gruppo',body:'C’è una novità nel tuo gruppo.',route:'groups'};
  if(job.ticket_id||type.startsWith('support_'))return {title:'Assistenza',body:'Hai una risposta alla tua richiesta.',route:'support-center'};
  if(type==='school_announcement'||type.startsWith('school_'))return {title:'Avviso della scuola',body:'La scuola ha pubblicato un avviso.',route:'avvisi'};
  if(type==='cash_anomaly')return {title:'Cassa',body:'Controlla una segnalazione di cassa.',route:'cash-workspace'};
  if(type==='pickup_reminder')return {title:'Ritiro tra poco',body:'Il tuo ordine è quasi pronto per il ritiro.',route:'orders'};
  if(type.includes('refund'))return {title:'Rimborso',body:'Il tuo rimborso ha un aggiornamento.',route:'orders'};
  if(type.includes('payment'))return {title:'Pagamento',body:'Il tuo pagamento ha un aggiornamento.',route:'orders'};
  return {title:'Il tuo ordine',body:'Il tuo ordine ha un aggiornamento.',route:'orders'};
 };
 const base=pick();
 const thread=job.order_id&&UUID.test(job.order_id)?'order-'+job.order_id:
  job.group_id&&UUID.test(job.group_id)?'group-'+job.group_id:
  job.ticket_id&&UUID.test(job.ticket_id)?'ticket-'+job.ticket_id:
  'notice-'+(job.notice_id||job.job_id);
 const notice=job.notice_id&&UUID.test(job.notice_id)?job.notice_id:'';
 return {
  title:base.title,
  body:lockScreenText(job.message)||base.body,
  url:(notice?'?avviso='+notice:'')+'#'+base.route,
  tag:'breakapp-'+thread,
  notice_id:notice,
  urgent:type==='pickup_reminder'||/annullat|spostat|non hai ritirato/i.test(job.message||'')
 };
}
