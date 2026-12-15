import { romeToday, isUpcomingWindow, isBookableWindow, sameDayClosed, cutoffLabel } from '../../core/pickup-time.js';
import { cartAdd, cartSetQuantity, cartSummary, toRpcItems } from './cart-core.js';
import { formatEuro, parseEuroToCents } from '../catalog/utils.js';
import { orderStatusLabel, slotLabel, availableSlots, boardOrders, productionTotals, windowLabel, orderStatusTone, paymentState } from './staff-board.js';
import { accuratePosition, schoolAccuracyLimit, schoolRequiresGeolocation } from '../../core/geolocation.js';
import { paymentError } from '../../core/payment-error.js';
import { confirmDialog, promptDialog } from '../../core/dialog.js';
import { friendlyError } from '../../core/errors.js';
import { showLocation, locationProblem } from '../../core/location-ui.js';
import { counterDueCents, counterDiscountNote, counterPriceSentence } from './counter-discount.js';
import { markReceiptsIssued } from './receipt-step.js';
import { REFUND_REASONS, OTHER_REASON, refundReason as chosenRefundReason, exchangeableLines, exchangeDifference, exchangeDifferenceText, returnCashNow, cashOutcomeText } from './refund-exchange.js';
import { ACTIVE, UNDO_MS, ticketActions, pendingText, handOver, counterError, ownCashSession, openCashSession } from './counter-flow.js';
import { groupTicket, groupTicketActions, groupPendingText, groupHandOver, groupCounterError, isGroupTicket, scanValid, parseGroupToken, GROUP_ACTIVE } from './group-counter.js';
import { usefulNotices } from '../notifications/routine-notices.js';

const elem = (tag, text='', cls='') => {
  const node=document.createElement(tag); node.className=cls; node.textContent=text; return node;
};
const report=(node,msg,error=false)=>{
  node.textContent=error?friendlyError(msg):msg; node.dataset.type=error?'error':'information';
};
const badge=(text,tone)=>{const node=elem('span',text,'status');node.dataset.tone=tone;return node;};
function positionOnce(signal,maxAccuracy) {
  return accuratePosition({signal,maxAccuracy,onProgress:accuracy=>showLocation(
    document.querySelector('#order-location'),'improving',
    {detail:'Precisione attuale: circa ±'+accuracy+' m (serve entro '+maxAccuracy+' m).'})});
}
export function initializeOrders(client,deployment={}) {
  if (!client) return;
  const section=document.querySelector('#orders');
  const staffPanel=document.querySelector('#staff-orders-section');
  const feedback=document.querySelector('#orders-feedback');
  const history=document.querySelector('#orders-list');
  const staffFeedback=document.querySelector('#staff-orders-feedback');
  const staffList=document.querySelector('#staff-orders-list');
  const staffSlotFilter=document.querySelector('#staff-slot-filter');
  const staffVisibilityFilter=document.querySelector('#staff-visibility-filter');
  const staffLiveStatus=document.querySelector('#staff-live-status');
  const staffProduction=document.querySelector('#staff-production-list');
  const staffProductionTotal=document.querySelector('#staff-production-total');
  const productDialog=document.querySelector('#product-dialog');
  const cartDialog=document.querySelector('#cart-dialog');
  const cartBar=document.querySelector('#cart-strip');
  const cartLines=document.querySelector('#cart-lines');
  const cartMessage=document.querySelector('#cart-feedback');
  const stepper=document.querySelector('#order-stepper');
  const slotSelect=document.querySelector('#order-window');
  const checkoutFeedback=document.querySelector('#order-checkout-feedback');
  const checkoutReview=document.querySelector('#order-review');
  const orderSubmit=document.querySelector('#order-submit');
  let user=null, context={schoolId:'',barId:'',products:[]}, cart=[], product=null;
  let windows=[], sameDayUntil=null, enabled=false, requestKey=null, staffSchools=[],version=0,locationAbort=null;
  let staffOrders=[],baristaSchools=[];
  let staffContextSchool=null;
  let staffFetchSequence=0,staffAuthVersion=0;
  const STAFF_PAGE_SIZE=250,STAFF_MAX_PAGES=8;
  const STAFF_FIELDS='id,school_id,bar_id,display_no,status,payment_status,payment_method,total_cents,pickup_windows(service_date,starts_at,ends_at),order_items(product_id,product_name,quantity,unit_cents)';
  let staffChannels=[],staffFallbackTimer=null,staffDebounceTimer=null;
  function stopStaffFeed(){
    clearInterval(staffFallbackTimer);
    clearTimeout(staffDebounceTimer);
    staffFallbackTimer=null;staffDebounceTimer=null;
    for(const channel of staffChannels)void client.removeChannel(channel);
    staffChannels=[];
  }
  function queueStaffRefresh(){
    if(!user||!staffSchools.length||document.hidden||!navigator.onLine)return;
    clearTimeout(staffDebounceTimer);
    staffDebounceTimer=setTimeout(()=>{void fetchStaffOrders();},350);
  }
  function startStaffFeed(){
    stopStaffFeed();
    if(!user||!staffSchools.length)return;
    const identity=user.id;
    const schools=staffContextSchool&&staffSchools.includes(staffContextSchool)
      ?[staffContextSchool]:staffSchools;
    for(const school of [...new Set(schools)]){
      const channel=client.channel('banco-'+identity+'-'+school);
      const config={schema:'public',table:'orders',filter:'school_id=eq.'+school};
      channel.on('postgres_changes',{...config,event:'INSERT'},queueStaffRefresh)
        .on('postgres_changes',{...config,event:'UPDATE'},queueStaffRefresh)
        .subscribe(status=>{
          if(user?.id!==identity)return;
          if(status==='SUBSCRIBED'){staffLiveStatus.textContent='In tempo reale';staffLiveStatus.dataset.state='live';}
          else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){
            staffLiveStatus.textContent='Tempo reale non disponibile · aggiornamento ogni 15 s';staffLiveStatus.dataset.state='error';}
        });
      staffChannels.push(channel);
    }
    // Realtime alone is not an availability guarantee: recover lost events.
    staffFallbackTimer=setInterval(()=>{
      if(user?.id===identity)queueStaffRefresh();
    },15000);
  }
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)queueStaffRefresh();
  });
  window.addEventListener('online',queueStaffRefresh);

  const stripeAttemptKeys=new Map();
  const stripeRefundKeys=new Map();
  const refundDialog=document.querySelector('#staff-refund-dialog');
  const refundForm=document.querySelector('#staff-refund-form');
  const refundSummary=document.querySelector('#staff-refund-summary');
  const refundReason=document.querySelector('#staff-refund-reason');
  const refundFeedback=document.querySelector('#staff-refund-feedback');
  const refundSubmit=document.querySelector('#staff-refund-submit');
  const refundHow=document.querySelector('#staff-refund-how');
  const refundReasonList=document.querySelector('#staff-refund-reason-list');
  const refundReasonsTitle=document.querySelector('#staff-refund-reasons-title');
  const refundReasonField=document.querySelector('#staff-refund-reason-field');
  const refundDrawer=document.querySelector('#staff-refund-drawer');
  const refundOpening=document.querySelector('#staff-refund-opening');
  const exchangeFields=document.querySelector('#staff-exchange-fields');
  const exchangeOut=document.querySelector('#staff-exchange-out');
  const exchangeQty=document.querySelector('#staff-exchange-qty');
  const exchangeIn=document.querySelector('#staff-exchange-in');
  const exchangeDiff=document.querySelector('#staff-exchange-diff');
  const exchangePay=document.querySelector('#staff-exchange-pay');
  const exchangeKeys=new Map();
  let selectedRefund=null,exchangeProducts=[],refundBusy=false,refundSession=undefined;
  const cashRefundList=document.querySelector('#staff-cash-refunds-list');
  const cashRefundFeedback=document.querySelector('#staff-cash-refunds-feedback');
  const cashReturnDialog=document.querySelector('#staff-cash-return-dialog');
  const cashReturnForm=document.querySelector('#staff-cash-return-form');
  const cashReturnSummary=document.querySelector('#staff-cash-return-summary');
  const cashReturnReason=document.querySelector('#staff-cash-return-reason');
  const cashReturnFeedback=document.querySelector('#staff-cash-return-feedback');
  const cashReturnSubmit=document.querySelector('#staff-cash-return-submit');
  const cashShiftHelp=document.querySelector('#staff-cash-return-shift-help');
  const cashGoCash=document.querySelector('#staff-cash-go-cash');
  let cashRefunds=[],selectedCashRefund=null,cashRefundVersion=0;
  cashGoCash.addEventListener('click',()=>{
    cashReturnDialog.close();location.hash='cash-workspace';
  });
  document.querySelector('#staff-cash-return-cancel').addEventListener('click',()=>cashReturnDialog.close());
  cashReturnDialog.addEventListener('close',()=>{
    selectedCashRefund=null;cashReturnForm.reset();cashReturnFeedback.textContent='';
    cashShiftHelp.hidden=true;cashGoCash.hidden=true;cashReturnSubmit.disabled=false;
  });
  async function checkCashRefundShift(obligation,barId){
    const actor=user?.id;
    const {data,error}=await client.rpc('cash_workspace',{p_school:obligation.school_id});
    if(!cashReturnDialog.open||selectedCashRefund?.id!==obligation.id||user?.id!==actor)return;
    if(error){
      report(cashReturnFeedback,'Non è stato possibile verificare il turno di cassa: '+error.message,true);
      return;
    }
    const hasShift=(data?.sessions||[]).some(s=>s.actor_id===actor&&!s.closed_at&&
      (!barId||s.bar_id===barId));
    if(!hasShift){
      cashShiftHelp.hidden=false;cashGoCash.hidden=false;cashReturnSubmit.disabled=true;
      report(cashReturnFeedback,'Nessun tuo turno di cassa aperto per questo ordine. Apri prima il turno con il profilo Barista, poi torna a registrare la restituzione.',true);
    }
  }
  cashReturnForm.addEventListener('submit',async event=>{
    event.preventDefault();
    const obligation=selectedCashRefund;
    if(!user||!obligation||cashReturnSubmit.disabled||!cashReturnForm.reportValidity())return;
    if(!staffSchools.includes(obligation.school_id)||obligation.status==='returned'){
      report(cashReturnFeedback,'Restituzione non più disponibile: aggiorna la lista.',true);return;
    }
    const actor=user.id;
    cashReturnSubmit.disabled=true;
    report(cashReturnFeedback,'Registrazione della restituzione in cassa…');
    try{
      const {error}=await client.rpc('confirm_cash_refund_return',{
        p_refund:obligation.id,p_reason:cashReturnReason.value.trim()
      });
      if(error)throw error;
      if(user?.id!==actor)return;
      cashReturnDialog.close();
      report(staffFeedback,'Restituzione di '+formatEuro(obligation.amount_cents)+' registrata in cassa.');
      await fetchStaffOrders();
    }catch(error){
      if(user?.id===actor){
        const needsShift=String(error?.message||'').includes('Apri il turno di cassa');
        cashShiftHelp.hidden=!needsShift;cashGoCash.hidden=!needsShift;
        report(cashReturnFeedback,needsShift
          ?'La restituzione non è stata registrata: manca il turno di cassa aperto. Non dare i soldi una seconda volta; aprila e riprova.'
          :'Restituzione non registrata: '+counterError(error)+' Se hai già dato i soldi, controlla i movimenti di cassa prima di riprovare.',true);
      }
    }finally{cashReturnSubmit.disabled=false;}
  });

  // Turno di cassa del barista: serve per dare contanti al cliente. Il banco lo
  // controlla prima e lo apre nello stesso passaggio, cosi' nessun rimborso in
  // contanti resta a meta' («Rimborso in elaborazione» senza fine).
  const cashToggle=document.querySelector('#staff-cash-toggle');
  let cashState={school:null,bar:null,session:null,checked:false};
  const baristaIn=schoolId=>baristaSchools.includes(schoolId);
  async function refreshCashState(){
    const school=staffContextSchool&&staffSchools.includes(staffContextSchool)?staffContextSchool:staffSchools[0];
    if(!user||!school||!baristaIn(school)){cashToggle.hidden=true;cashState={school:null,bar:null,session:null,checked:false};return;}
    const actor=user.id;
    const {data,error}=await client.rpc('cash_workspace',{p_school:school});
    if(user?.id!==actor)return;
    const own=(data?.sessions||[]).find(s=>s.actor_id===actor&&!s.closed_at);
    cashState={school,bar:own?.bar_id||cashState.bar,session:error?null:own?.id||null,checked:!error};
    cashToggle.hidden=!!error;
    cashToggle.textContent=own?'Cassa aperta':'Apri cassa';
    cashToggle.dataset.state=own?'open':'closed';
  }
  async function barOf(schoolId){
    const known=staffOrders.find(o=>o.school_id===schoolId)?.bar_id;
    if(known)return known;
    const {data}=await client.from('bars').select('id').eq('school_id',schoolId).eq('is_active',true).order('name').limit(1);
    return data?.[0]?.id||null;
  }
  // Restituisce l'id del turno aperto (aprendolo se serve) oppure null.
  async function ensureCashSession(schoolId,barId,openingText){
    if(!user||!baristaIn(schoolId))return null;
    const found=await ownCashSession(client,schoolId,barId,user.id);
    if(found.error)throw found.error;
    if(found.id)return found.id;
    let text=openingText;
    if(text==null){
      text=await promptDialog({title:'Apri la cassa',label:'Fondo cassa (€)',value:'0,00',confirmLabel:'Apri cassa',required:true});
      if(text==null)return null;
    }
    const opened=await openCashSession(client,barId||await barOf(schoolId),parseEuroToCents(text||'0'));
    if(opened.error)throw opened.error;
    await refreshCashState();
    return opened.id;
  }
  cashToggle.addEventListener('click',async()=>{
    if(cashToggle.dataset.state==='open'){location.hash='cash-workspace';return;}
    try{
      const school=cashState.school;
      if(!school)return;
      const id=await ensureCashSession(school,cashState.bar||await barOf(school),null);
      if(id)report(staffFeedback,'Cassa aperta.');
    }catch(error){report(staffFeedback,'Cassa non aperta: '+counterError(error),true);}
  });

  const refundMode=()=>refundForm.querySelector('input[name="staff-refund-mode"]:checked')?.value||'refund';
  const exchangePayMethod=()=>refundForm.querySelector('input[name="staff-exchange-pay"]:checked')?.value||'cash';
  for(const text of [...REFUND_REASONS,OTHER_REASON]){
    const chip=elem('button',text===OTHER_REASON?'Altro…':text,'button button-outline reason-chip');
    chip.type='submit';chip.name='reason';chip.value=text;
    refundReasonList.append(chip);
  }
  function exchangeChoice(){
    const line=exchangeableLines(selectedRefund).find(x=>x.product_id===exchangeOut.value);
    const product=exchangeProducts.find(x=>x.id===exchangeIn.value);
    const quantity=Math.min(Number(exchangeQty.value)||1,line?.quantity||1);
    return {line,product,quantity,diff:line&&product?exchangeDifference(line.unit_cents,product.price_cents,quantity):0};
  }
  function syncRefundForm(){
    const o=selectedRefund;if(!o)return;
    const exchange=refundMode()==='exchange';
    exchangeFields.hidden=!exchange;
    // Cassa chiusa: si apre nello stesso tocco, con il fondo scritto qui.
    refundDrawer.hidden=!(refundSession===null&&baristaIn(o.school_id));
    if(!exchange){
      refundHow.textContent=baristaIn(o.school_id)
        ?'I soldi tornano come sono stati pagati: quelli con carta tornano sulla carta, quelli in contanti o POS li dai tu in contanti e batti il reso.'
        :'I soldi tornano come sono stati pagati. I contanti al cliente li dà e li registra un barista con la cassa aperta.';
      refundReasonsTitle.textContent='Tocca il motivo: il rimborso parte subito';
      refundSubmit.textContent='Rimborsa';refundSubmit.className='button button-danger';
      return;
    }
    refundHow.textContent='Il cliente rende un prodotto e ne prende un altro. Se costa di più paga la differenza, se costa di meno gli torna come ha pagato.';
    const line=exchangeableLines(o).find(x=>x.product_id===exchangeOut.value);
    exchangeQty.max=String(line?.quantity||1);
    const {product,diff}=exchangeChoice();
    exchangeDiff.textContent=product&&line?exchangeDifferenceText(diff)+(diff>0?' Batti lo scontrino della differenza.':''):'';
    exchangePay.hidden=!(diff>0);
    refundReasonsTitle.textContent=diff>0
      ?'Incassa '+formatEuro(diff)+(exchangePayMethod()==='cash'?' in contanti':' con il POS')+', poi tocca il motivo'
      :'Tocca il motivo per registrare il cambio';
    refundSubmit.textContent='Registra il cambio';refundSubmit.className='button button-primary';
  }
  async function loadExchangeProducts(o){
    exchangeIn.replaceChildren(new Option('Caricamento prodotti…',''));
    const {data,error}=await client.from('products').select('id,name,price_cents')
      .eq('bar_id',o.bar_id).eq('is_active',true).order('name');
    if(selectedRefund?.id!==o.id)return;
    if(error){exchangeIn.replaceChildren(new Option('Prodotti non disponibili','')); report(refundFeedback,'Impossibile leggere i prodotti: '+error.message,true);return;}
    exchangeProducts=(data||[]).filter(p=>Number.isFinite(Number(p.price_cents)));
    exchangeIn.replaceChildren(new Option('Scegli il prodotto',''),...exchangeProducts.map(p=>new Option(p.name+' · '+formatEuro(p.price_cents),p.id)));
    syncRefundForm();
  }
  function openRefund(o){
    if(!user||!staffSchools.includes(o.school_id))return;
    selectedRefund=o;exchangeProducts=[];refundSession=undefined;
    refundForm.reset();refundFeedback.textContent='';refundReasonField.hidden=true;refundSubmit.hidden=true;
    refundOpening.value='0,00';
    refundSummary.textContent='Ordine #'+o.display_no+' · '+formatEuro(o.total_cents);
    const lines=exchangeableLines(o);
    exchangeOut.replaceChildren(...lines.map(x=>new Option(x.quantity+'× '+x.product_name+' · '+formatEuro(x.unit_cents),x.product_id)));
    const canExchange=o.status==='delivered'&&lines.length>0;
    refundForm.querySelector('input[name="staff-refund-mode"][value="exchange"]').disabled=!canExchange;
    exchangeIn.replaceChildren();exchangeDiff.textContent='';
    syncRefundForm();
    refundDialog.showModal();
    refundReasonList.querySelector('button')?.focus();
    // Controllo della cassa in sottofondo: se e' chiusa compare il fondo da usare.
    if(baristaIn(o.school_id))void ownCashSession(client,o.school_id,o.bar_id,user.id).then(found=>{
      if(selectedRefund?.id!==o.id)return;
      refundSession=found.error?undefined:found.id;syncRefundForm();
    });
  }
  refundForm.addEventListener('change',event=>{
    if(event.target.name==='staff-refund-mode'&&refundMode()==='exchange'&&selectedRefund&&!exchangeProducts.length)void loadExchangeProducts(selectedRefund);
    syncRefundForm();
  });
  exchangeQty.addEventListener('input',syncRefundForm);
  document.querySelector('#staff-refund-cancel').addEventListener('click',()=>refundDialog.close());
  refundDialog.addEventListener('close',()=>{if(!refundBusy){selectedRefund=null;refundForm.reset();refundFeedback.textContent='';}});
  // Contanti al cliente: registrati subito nel turno di cassa, nessuna domanda in piu'.
  async function giveBackCash(o,reason){
    const outcome=await returnCashNow(client,o.id,reason);
    if(outcome.returned>0){const problem=await markReceiptsIssued(client,o.id);if(problem)return cashOutcomeText(outcome)+' '+problem;}
    return outcome.returned>0
      ?'Dai '+formatEuro(outcome.returned)+' in contanti al cliente e batti il reso. '+(outcome.pending?cashOutcomeText({...outcome,returned:0}):'')
      :cashOutcomeText(outcome);
  }
  function setRefundBusy(busy){
    refundBusy=busy;
    for(const button of refundForm.querySelectorAll('button'))button.disabled=busy&&button.id!=='staff-refund-cancel';
  }
  refundForm.addEventListener('submit',async event=>{
    event.preventDefault();
    const o=selectedRefund;
    if(!user||!o||refundBusy)return;
    const picked=event.submitter?.name==='reason'?event.submitter.value:null;
    if(picked===OTHER_REASON){
      refundReasonField.hidden=false;refundSubmit.hidden=false;refundReason.required=true;refundReason.focus();return;
    }
    const reason=picked?chosenRefundReason(picked,''):chosenRefundReason(OTHER_REASON,refundReason.value);
    if(!reason){report(refundFeedback,'Scrivi un motivo di almeno 8 caratteri.',true);refundReason.focus();return;}
    if(!staffSchools.includes(o.school_id)||!['delivered','no_show'].includes(o.status)||o.payment_status!=='paid'){
      report(refundFeedback,'L’ordine non è più rimborsabile: la lista è stata aggiornata.',true);void fetchStaffOrders();return;
    }
    setRefundBusy(true);
    try{
      // Cassa prima di tutto: senza turno aperto i contanti resterebbero da registrare.
      if(refundSession===null&&baristaIn(o.school_id)){
        report(refundFeedback,'Apro la cassa…');
        refundSession=await ensureCashSession(o.school_id,o.bar_id,refundOpening.value.trim()||'0');
      }
      if(refundMode()==='exchange'){await submitExchange(o,reason);return;}
      report(refundFeedback,'Rimborso in corso…');
      const key=stripeRefundKeys.get(o.id)||crypto.randomUUID();
      stripeRefundKeys.set(o.id,key);
      const {data,error}=await client.rpc('request_completed_order_refund',{
        p_kind:'individual',p_order:o.id,p_key:key,p_reason:reason
      });
      if(error)throw error;
      const online=Array.isArray(data?.online)?data.online:[];
      const cash=Number(data?.cash_pending||0);
      if(!online.length&&!cash)throw new Error('Non c’è niente da rimborsare su questo ordine.');
      stripeRefundKeys.delete(o.id);
      const parts=[];
      if(online.length)parts.push('Sulla carta torna '+formatEuro(online.reduce((n,x)=>n+Number(x.amount_cents||0),0))+': il cliente lo vede in pochi giorni.');
      if(cash>0)parts.push(baristaIn(o.school_id)?await giveBackCash(o,reason):'Contanti da dare: '+formatEuro(cash)+'. Li registra un barista con la cassa aperta.');
      refundBusy=false;refundDialog.close();
      report(staffFeedback,'#'+o.display_no+' rimborsato. '+parts.join(' '));
      await fetchStaffOrders();
    }catch(e){
      report(refundFeedback,'Rimborso non fatto: '+counterError(e),true);
    }finally{setRefundBusy(false);}
  });
  async function submitExchange(o,reason){
    const {line,product,quantity,diff}=exchangeChoice();
    if(!line||!product){report(refundFeedback,'Scegli il prodotto che rende e quello che prende.',true);return;}
    if(line.product_id===product.id){report(refundFeedback,'Scegli un prodotto diverso.',true);return;}
    const method=diff>0?exchangePayMethod():null;
    try{
      report(refundFeedback,'Registro il cambio…');
      const key=exchangeKeys.get(o.id)||crypto.randomUUID();
      exchangeKeys.set(o.id,key);
      const {error}=await client.rpc('exchange_order_item',{
        p_order:o.id,p_product_out:line.product_id,p_quantity:quantity,p_product_in:product.id,
        p_method:method,p_key:key,p_reason:reason
      });
      if(error)throw error;
      exchangeKeys.delete(o.id);
      const parts=['Cambio registrato: '+quantity+'× '+product.name+' al posto di '+line.product_name+'.'];
      if(diff>0){const problem=await markReceiptsIssued(client,o.id);if(problem)parts.push(problem);}
      if(diff<0){
        const {data:due}=await client.rpc('order_cash_refunds_to_return',{p_order:o.id});
        const cash=(Array.isArray(due)?due:[]).reduce((n,x)=>n+Number(x.amount_cents||0),0);
        if(cash>0)parts.push(await giveBackCash(o,reason));
        if(cash<-diff)parts.push('La differenza pagata con carta torna sulla carta.');
      }
      refundBusy=false;refundDialog.close();
      report(staffFeedback,parts.join(' '));
      await fetchStaffOrders();
    }catch(e){
      report(refundFeedback,'Cambio non registrato: '+counterError(e),true);
    }
  }
  const couponDisclosure=elem('details','','checkout-coupon');
  const couponLabel=elem('label','Codice sconto');
  couponLabel.htmlFor='order-coupon';
  const coupon=document.createElement('input');
  coupon.id='order-coupon';coupon.maxLength=32;coupon.placeholder='Inserisci un codice sconto';
  couponLabel.append(coupon);
  couponDisclosure.append(elem('summary','Hai un codice sconto?'),couponLabel);
  checkoutReview.after(couponDisclosure);
  const favorite=elem('button','Aggiungi ai preferiti','button button-outline button-small');favorite.type='button';productDialog.append(favorite);
  const favoriteStatus=elem('p');favoriteStatus.setAttribute('role','status');productDialog.append(favoriteStatus);
  const favoritesBox=elem('section','','panel favorites-card');favoritesBox.setAttribute('aria-label','Preferiti');section.append(favoritesBox);
  async function loadFavorites(){
    if(!user){favoritesBox.replaceChildren();return;}
    const uid=user.id,r=await client.from('customer_favorites').select('product_id,products(id,name,bar_id,price_cents)').eq('user_id',uid);
    if(user?.id!==uid)return;favoritesBox.replaceChildren(elem('h2','Preferiti'));
    const chips=elem('div');favoritesBox.append(chips);
    if(r.error){favoritesBox.append(elem('p',friendlyError(r.error),'help'));return;}
    if(!r.data?.length){favoritesBox.hidden=true;return;}
    favoritesBox.hidden=false;
    for(const row of r.data||[]){const p=row.products;if(!p)continue;
      const b=elem('button',p.name+' · '+formatEuro(p.price_cents),'button button-outline button-small');b.type='button';
      b.addEventListener('click',()=>{
        if(context.barId!==p.bar_id)return report(feedback,'Seleziona nel menu il bar del prodotto '+p.name+'.',true);
        window.dispatchEvent(new CustomEvent('breakapp:product-open',{detail:{id:p.id}}));
      });chips.append(b);
    }
  }
  favorite.addEventListener('click',async()=>{
    if(!user||!product)return;favorite.disabled=true;const uid=user.id,pid=product.id;
    try{
      const current=await client.from('customer_favorites').select('product_id').eq('user_id',uid).eq('product_id',pid).maybeSingle();if(current.error)throw current.error;
      const r=current.data?await client.from('customer_favorites').delete().eq('user_id',uid).eq('product_id',pid):await client.from('customer_favorites').insert({user_id:uid,product_id:pid});
      if(r.error)throw r.error;report(favoriteStatus,current.data?'Rimosso dai preferiti.':'Aggiunto ai preferiti.');favorite.textContent=current.data?'Aggiungi ai preferiti':'Togli dai preferiti';await loadFavorites();
    }catch(error){report(favoriteStatus,error.message,true);}finally{favorite.disabled=false;}
  });

  function total(){return cartSummary(cart,context.products);}
  function showCartBar(){
    if (!cart.length){cartBar.hidden=true;return;}
    try {
      const summary=total();
      document.querySelector('#cart-count').textContent=String(summary.count);
      document.querySelector('#cart-total').textContent=formatEuro(summary.totalCents);
      cartBar.hidden=false;
    } catch(err){ cart=[];cartBar.hidden=true;report(cartMessage,err.message,true); }
  }
  function announceCart(){
    window.dispatchEvent(new CustomEvent('breakapp:cart-changed',{detail:{barId:context.barId,
      quantities:Object.fromEntries(cart.map(x=>[x.product_id,x.quantity]))}}));
  }
  function changeCart(next){cart=next;requestKey=null;showCartBar();renderCart();announceCart();}
  function renderCart(){
    cartLines.replaceChildren();
    const proceed=document.querySelector('#cart-checkout');
    proceed.disabled=true;
    if (!cart.length){cartLines.append(elem('p','Il carrello è vuoto. Aggiungi qualcosa dal menu.'));report(cartMessage,'');return;}
    try {
      const sum=total();
      sum.lines.forEach(line=>{
        const row=elem('div','','cart-line');
        row.append(elem('strong',line.name,'cart-line-name'),
          elem('span',formatEuro(line.subtotalCents),'cart-line-price'),
          elem('span',line.quantity>1?formatEuro(Math.round(line.subtotalCents/line.quantity))+' l’uno':'','cart-line-unit'));
        const actions=elem('div','','stepper');
        const quantity=elem('output',String(line.quantity));quantity.setAttribute('aria-label','Quantità di '+line.name);
        for(const [label,n] of [['−',line.quantity-1],['+',line.quantity+1]]){
          const button=elem('button',label);
          button.type='button';button.setAttribute('aria-label',(label==='+'?'Aggiungi uno: ':n===0?'Togli dal carrello: ':'Togli uno: ')+line.name);
          button.addEventListener('click',()=>{try{changeCart(cartSetQuantity(cart,line.product_id,n));cartLines.querySelector('.cart-line:nth-child('+(sum.lines.indexOf(line)+1)+') button:'+(label==='+'?'last-of-type':'first-of-type'))?.focus();}catch(err){report(cartMessage,err.message,true);}});
          actions.append(button);
          if(label==='−')actions.append(quantity);
        }
        row.append(actions);cartLines.append(row);
      });
      const totalRow=elem('div','','cart-total');
      const label=elem('span','Totale');label.append(elem('small','Confermato dal bar alla prenotazione'));
      totalRow.append(label,elem('strong',formatEuro(sum.totalCents)));
      cartLines.append(totalRow);
      proceed.disabled=!enabled || !windows.length;
      if(enabled)report(cartMessage,'');
      else if(!cartMessage.textContent||cartMessage.dataset.type!=='error')report(cartMessage,'Le prenotazioni per questo bar non sono ancora attive.',true);
    } catch(err){report(cartMessage,err.message,true);}
  }
  window.addEventListener('breakapp:catalog-ready',event=>{
    const next=event.detail;
    if(context.barId!==next.barId||context.schoolId!==next.schoolId) cart=[];
    context=next;requestKey=null;showCartBar();
    if(cartDialog.open)renderCart();
    if(user)void fetchWindows();
  });
  window.addEventListener('breakapp:quick-add',event=>{
    const id=event.detail?.id,barId=event.detail?.barId;
    if(!id||barId!==context.barId)return;
    if(!user){
      window.dispatchEvent(new CustomEvent('breakapp:product-open',{detail:{id}}));
      return;
    }
    const product=context.products.find(p=>p.id===id && p.is_active);
    const status=document.querySelector('#menu-status');
    if(!product)return report(status,'Questo prodotto non è più disponibile. Aggiorna il menu.',true);
    try{
      if(!cart.some(x=>x.product_id===id)&&cart.length>=100)
        throw new Error('Il carrello contiene già il numero massimo di prodotti.');
      changeCart(cartAdd(cart,id,1));
    }catch(error){report(status,error?.message||'Impossibile aggiungere il prodotto.',true);}
  });
  window.addEventListener('breakapp:quick-set',event=>{
    const id=event.detail?.id,barId=event.detail?.barId,quantity=Number(event.detail?.quantity);
    if(!user||!id||barId!==context.barId||!Number.isSafeInteger(quantity))return;
    try{changeCart(cartSetQuantity(cart,id,quantity));}
    catch(error){report(document.querySelector('#menu-status'),error?.message||'Quantità non aggiornata.',true);}
  });
  window.addEventListener('breakapp:product-open',event=>{
    if(!user)return;
    favoriteStatus.textContent='';
    product=context.products.find(p=>p.id===event.detail.id);
    if(!product)return;
    document.querySelector('#product-name').textContent=product.name;
    const description=document.querySelector('#product-description');
    description.textContent=product.description||'';description.hidden=!product.description;
    document.querySelector('#product-price').textContent=formatEuro(product.price_cents);
    document.querySelector('#product-ingredients').textContent=product.ingredients
      ? product.ingredients
      : 'Non pubblicati. Chiedi al bar.';
    const allergenNames={
      gluten:'Glutine',crustaceans:'Crostacei',eggs:'Uova',fish:'Pesce',
      peanuts:'Arachidi',soy:'Soia',milk:'Latte',nuts:'Frutta a guscio',
      celery:'Sedano',mustard:'Senape',sesame:'Sesamo',sulphites:'Solfiti',
      lupin:'Lupini',molluscs:'Molluschi'
    };
    document.querySelector('#product-allergens').textContent=product.allergens?.length
      ? product.allergens.map(x=>allergenNames[x]||x).join(', ')+'. Possibili tracce: chiedi al bar.'
      : 'Non dichiarati. Chiedi conferma al bar.';
    const inCart=cart.find(x=>x.product_id===product.id)?.quantity||0;
    document.querySelector('#product-add').textContent=inCart?'Aggiungi (nel carrello: '+inCart+')':'Aggiungi al carrello';
    const image=document.querySelector('#product-image');
    if(product.image_path){
      image.src=client.storage.from('breakapp-product-images').getPublicUrl(product.image_path).data.publicUrl;
      image.alt='Foto di '+product.name;image.hidden=false;
    }else{image.hidden=true;image.removeAttribute('src');}
    document.querySelector('#product-quantity').value='1';
    productDialog.showModal();
  });
  document.querySelector('#product-add').addEventListener('click',()=>{
    try {
      const q=Number(document.querySelector('#product-quantity').value);
      changeCart(cartAdd(cart,product.id,q));productDialog.close();
    } catch(err){report(cartMessage,err.message,true);}
  });
  document.querySelector('#cart-open').addEventListener('click',()=>{dropStartedWindows();renderCart();cartDialog.showModal();});
  async function fetchWindows(){
    const seq=++version,chosen=slotSelect.value;
    enabled=false;windows=[];slotSelect.replaceChildren();
    const banner=document.querySelector('#menu-service-alert');
    banner.hidden=true;banner.replaceChildren();
    if(!user||!context.barId)return;
    const [win,service,closures,hours,rule]=await Promise.all([
      client.from('pickup_windows')
        .select('id,service_date,starts_at,ends_at').eq('bar_id',context.barId)
        .eq('is_active',true).gte('service_date',romeToday()).order('service_date').order('starts_at').limit(150),
      client.from('bar_service_state').select('accepting_orders,reason')
        .eq('bar_id',context.barId).maybeSingle(),
      client.from('bar_closures').select('service_date,starts_at,ends_at,reopened_at')
        .eq('bar_id',context.barId).is('reopened_at',null).limit(200),
      client.from('bar_opening_hours').select('weekday,starts_at,ends_at')
        .eq('bar_id',context.barId),
      context.schoolId?client.from('schools').select('same_day_booking_until')
        .eq('id',context.schoolId).maybeSingle():Promise.resolve({data:null})
    ]);
    if(seq!==version)return;
    const failure=win.error||service.error||closures.error||hours.error;
    // Older databases without the column still work: no same-day limit.
    sameDayUntil=rule?.error?null:(rule?.data?.same_day_booking_until||null);
    if(failure){
      report(cartMessage,'Impossibile verificare orari o disponibilità: '+failure.message,true);
      renderCart();return;
    }
    const paused=service.data?.accepting_orders===false;
    const closed=closures.data||[],open=hours.data||[];
    const upcoming=(win.data||[]).filter(w=>isUpcomingWindow(w));
    const todayClosed=upcoming.some(w=>sameDayClosed(w,sameDayUntil));
    const valid=upcoming.filter(w=>!sameDayClosed(w,sameDayUntil)).filter(w=>{
      const localDow=new Date(w.service_date+'T12:00:00Z').getUTCDay();
      const opened=open.some(h=>h.weekday===localDow&&
        h.starts_at<=w.starts_at&&h.ends_at>=w.ends_at);
      const excluded=closed.some(c=>c.service_date===w.service_date
        &&c.starts_at<w.ends_at&&c.ends_at>w.starts_at);
      return opened&&!excluded;
    });
    windows=paused?[]:valid;
    enabled=!paused && windows.length>0;
    windows.forEach(w=>slotSelect.add(new Option(windowLabel(w),w.id)));
    if(windows.some(w=>w.id===chosen))slotSelect.value=chosen;
    renderSlotOptions();
    if(paused){
      banner.hidden=false;
      banner.textContent='Nuove prenotazioni temporaneamente sospese. Motivo: '+
        (service.data.reason||'necessità operativa')+'. Il menu rimane consultabile.';
      report(cartMessage,'Nuove prenotazioni sospese per il bar selezionato.',true);
    }else if(!windows.length&&todayClosed){
      banner.hidden=false;
      banner.textContent='Le prenotazioni per oggi si chiudono alle '+cutoffLabel(sameDayUntil)+'. Puoi prenotare per i prossimi giorni.';
      report(cartMessage,'Prenotazioni per oggi chiuse.',true);
    }else if(sameDayUntil&&todayClosed){
      banner.hidden=false;
      banner.textContent='Le prenotazioni per oggi sono chiuse dalle '+cutoffLabel(sameDayUntil)+'. Puoi prenotare per i prossimi giorni.';
    }else if(sameDayUntil&&windows.some(w=>w.service_date===romeToday())){
      banner.hidden=false;
      banner.textContent='Per oggi si prenota entro le '+cutoffLabel(sameDayUntil)+'.';
    }else if(!windows.length){
      banner.hidden=false;
      banner.textContent='Nessuna fascia prenotabile: il bar potrebbe essere chiuso oppure le fasce non sono ancora state configurate.';
      report(cartMessage,'Nessuna fascia di ritiro attualmente prenotabile.',true);
    }
    renderCart();
  }
  window.addEventListener('breakapp:service-changed',event=>{
    if(event.detail?.barId===context.barId && user)void fetchWindows();
  });
  // The list is loaded once, but the page can stay open for hours: a slot that
  // has started must leave the picker right away, without a reload.
  function dropStartedWindows(){
    const open=windows.filter(w=>isBookableWindow(w,sameDayUntil));
    if(open.length===windows.length)return;
    windows=open;
    for(const option of [...slotSelect.options])if(!open.some(w=>w.id===option.value))option.remove();
    if(!open.some(w=>w.id===slotSelect.value))slotSelect.value=open[0]?.id||'';
    renderSlotOptions();
    if(!open.length){
      enabled=false;
      if(stepper.open)report(checkoutFeedback,'Le fasce di ritiro disponibili si sono chiuse.',true);
      void fetchWindows();
    }
    if(cartDialog.open)renderCart();
  }
  setInterval(()=>{if(user&&windows.length)dropStartedWindows();},15000);
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'&&user&&context.barId)void fetchWindows();
  });
  // Visible slot picker; the native select stays the source of truth.
  const slotOptions=elem('div','','slot-options');slotOptions.setAttribute('role','radiogroup');
  slotOptions.setAttribute('aria-label','Fascia di ritiro');
  slotSelect.after(slotOptions);slotSelect.classList.add('is-enhanced');slotSelect.tabIndex=-1;slotSelect.setAttribute('aria-hidden','true');
  function renderSlotOptions(){
    slotOptions.replaceChildren();
    let day='';
    for(const w of windows){
      const [when,time]=windowLabel(w).split(' · ');
      if(when!==day){day=when;slotOptions.append(elem('p',when,'slot-day'));}
      const option=elem('label','','slot-option');
      const radio=document.createElement('input');radio.type='radio';radio.name='order-window-choice';radio.value=w.id;
      radio.checked=slotSelect.value===w.id;
      radio.addEventListener('change',()=>{if(radio.checked){slotSelect.value=w.id;report(checkoutFeedback,'');}});
      option.append(radio,elem('strong',time));
      option.setAttribute('aria-label',when+', '+time);
      slotOptions.append(option);
    }
  }
  // Un solo passaggio: fascia (la prima libera è già scelta), riepilogo e conferma.
  function drawReview(){
    const s=total();
    const lines=elem('ul','','review-list');
    for(const line of s.lines){const li=elem('li');li.append(elem('span',line.quantity+'× '+line.name),elem('span',formatEuro(line.subtotalCents)));lines.append(li);}
    const facts=elem('dl','','review-facts');
    const row=elem('div');row.append(elem('dt','Pagamento'),elem('dd','Al banco, in contanti o POS'));facts.append(row);
    const totalRow=elem('div','','review-total');
    const label=elem('span','Totale');label.append(elem('small','Il bar conferma prezzi e disponibilità'));
    totalRow.append(label,elem('strong',formatEuro(s.totalCents)));
    checkoutReview.replaceChildren(lines,facts,totalRow);
  }
  function drawCheckout(){
    if(!windows.some(w=>w.id===slotSelect.value))slotSelect.value=windows[0]?.id||'';
    renderSlotOptions();drawReview();
    const where=document.querySelector('#order-location');
    showLocation(where,'idle');
    // Il riquadro posizione compare solo se la scuola la richiede davvero.
    where.hidden=true;
    void schoolRequiresGeolocation(client,context.schoolId).then(required=>{where.hidden=!required;}).catch(()=>{where.hidden=false;});
  }
  document.querySelector('#cart-checkout').addEventListener('click',()=>{
    dropStartedWindows();
    if(!enabled||!windows.length)return;
    report(checkoutFeedback,'');cartDialog.close();drawCheckout();stepper.showModal();
  });
  stepper.addEventListener('close',()=>{locationAbort?.abort();locationAbort=null;});
  orderSubmit.addEventListener('click',async()=>{
    dropStartedWindows();
    if(!user||!cart.length||!enabled)return;
    if(!slotSelect.value){report(checkoutFeedback,'Scegli quando ritiri.',true);return;}
    orderSubmit.disabled=true;report(checkoutFeedback,'');
    const where=document.querySelector('#order-location');
    showLocation(where,'pending');
    const controller=new AbortController();locationAbort=controller;
    try {
      let loc=null;
      const requireGPS=await schoolRequiresGeolocation(client,context.schoolId);
      if(requireGPS){
        where.hidden=false;
        try{loc=await positionOnce(controller.signal,await schoolAccuracyLimit(client,context.schoolId));}
        catch(error){const key=error.name!=='AbortError'&&locationProblem(error);if(key){showLocation(where,key,{detail:error.message});return;}throw error;}
      }
      if(!stepper.open)return;
      where.hidden=false;showLocation(where,'ok',{detail:requireGPS?'Posizione verificata. Invio della prenotazione…':'Invio della prenotazione…'});
      requestKey??=crypto.randomUUID();
      const {data,error}=await client.rpc('submit_promoted_order',{
        p_bar:context.barId,p_window:slotSelect.value,p_items:toRpcItems(cart),
        p_key:requestKey,p_latitude:loc?.coords.latitude??null,p_code:coupon.value.trim(),
        p_longitude:loc?.coords.longitude??null,p_accuracy:loc?.coords.accuracy??null,
        p_observed:loc?new Date(loc.timestamp).toISOString():null
      });
      if(error){const key=locationProblem(error);if(key){showLocation(where,key);report(checkoutFeedback,'');return;}throw error;}
      if(!data)throw new Error('Conferma non ricevuta: controlla i tuoi ordini prima di riprovare.');
      changeCart([]);requestKey=null;coupon.value='';stepper.close();
      await loadOrders();location.hash='orders';
      report(feedback,'Prenotazione confermata. Mostra il QR al bar quando l’ordine è pronto.');
      window.dispatchEvent(new CustomEvent('breakapp:order-placed'));
    } catch(err){if(err.name!=='AbortError'){showLocation(where,'idle');report(checkoutFeedback,err.message||'Ordine non riuscito.',true);}}
    finally{if(locationAbort===controller)locationAbort=null;orderSubmit.disabled=false;}
  });
  // Read only once the person actually has the Orders page in front of them.
  let shownOrderNotices=[];
  async function markShownNoticesRead(){
    const section=document.querySelector('#orders');
    if(!user||!shownOrderNotices.length||section?.hidden||document.visibilityState!=='visible')return;
    const ids=shownOrderNotices;shownOrderNotices=[];
    const {error}=await client.from('customer_notifications').update({read_at:new Date().toISOString()})
      .eq('user_id',user.id).in('id',ids).is('read_at',null);
    if(error){shownOrderNotices=ids;return;}
    window.dispatchEvent(new CustomEvent('breakapp:notices-changed'));
  }
  const ordersSection=document.querySelector('#orders');
  if(ordersSection)new MutationObserver(()=>{if(!ordersSection.hidden)void markShownNoticesRead();})
    .observe(ordersSection,{attributes:true,attributeFilter:['hidden']});
  document.addEventListener('visibilitychange',()=>void markShownNoticesRead());
  async function loadOrders(){
    if(!user)return;
    void loadFavorites();
    report(feedback,'Caricamento ordini…');
    const {data,error}=await client.from('orders')
      .select('id,bar_id,school_id,display_no,pickup_token,status,payment_status,total_cents,created_at,pickup_windows(service_date,starts_at),order_items(product_id,product_name,quantity)')
      .eq('customer_id',user.id).order('created_at',{ascending:false}).limit(50);
    if(error){report(feedback,'Ordini non disponibili: '+error.message,true);return;}
    // Lo sconto al banco e' della scuola: gli ordini non hanno un legame diretto
    // con schools, quindi si legge a parte (una riga per scuola).
    const schoolIds=[...new Set((data||[]).map(o=>o.school_id).filter(Boolean))];
    const discounts=new Map();
    if(schoolIds.length){
      const {data:rows}=await client.from('schools').select('id,counter_discount_bps').in('id',schoolIds);
      for(const r of rows||[])discounts.set(r.id,r.counter_discount_bps);
    }
    history.replaceChildren();
    const STEPS=[['confirmed','Confermato'],['preparing','Preparazione'],['ready','Pronto'],['delivered','Ritirato']];
    for(const o of data||[]){
      const box=elem('article','','order-card customer-order');
      box.dataset.status=o.status;box.dataset.orderId=o.id;box.tabIndex=-1;
      const head=elem('header','','order-card-head');
      head.append(elem('h3',`Ordine #${o.display_no}`),badge(orderStatusLabel(o.status),orderStatusTone(o.status)));
      box.append(head);
      const position=STEPS.findIndex(([key])=>key===o.status);
      if(position>=0){
        const progress=elem('ol','','order-progress');progress.setAttribute('aria-label','Avanzamento dell’ordine');
        STEPS.forEach(([,label],index)=>{
          const li=elem('li',label);li.dataset.done=String(index<position||(index===position&&o.status==='delivered'));
          if(index===position&&o.status!=='delivered')li.setAttribute('aria-current','step');
          progress.append(li);
        });
        box.append(progress);
      }
      const pay=paymentState(o);
      const meta=elem('p','','order-meta');
      meta.append(elem('span','Ritiro '+slotLabel(o)),elem('strong',formatEuro(o.total_cents)),badge(pay.label,pay.tone));
      box.append(meta);
      const counterPrice=['confirmed','preparing','ready'].includes(o.status)&&o.payment_status==='due'
        ?counterPriceSentence(o.total_cents,discounts.get(o.school_id),formatEuro):'';
      if(counterPrice)box.append(elem('p',counterPrice,'order-counter-price'));
      const ul=elem('ul','','order-items');
      (o.order_items||[]).forEach(x=>{const li=elem('li');li.append(elem('b',x.quantity+'× '),document.createTextNode(x.product_name));ul.append(li);});
      box.append(ul);
      const primary=elem('div','','order-actions');
      const secondary=elem('div','','order-actions');
      const open=!['cancelled','delivered','no_show'].includes(o.status);
      if(open && o.pickup_token){
        const ticket=elem('button','Mostra QR di ritiro','button button-primary');
        ticket.type='button';
        ticket.addEventListener('click',()=>{
          window.dispatchEvent(new CustomEvent('breakapp:pickup-ticket',{
            detail:{pickupToken:o.pickup_token,displayNo:o.display_no}
          }));
        });
        primary.append(ticket);
      }
      if(open&&o.payment_status==='due'&&o.total_cents>0&&deployment.onlinePayments!==false){
        const stripe=elem('button','Paga online','button button-outline');
        stripe.type='button';
        stripe.addEventListener('click',async()=>{
          if(!await confirmDialog({title:'Pagare online '+formatEuro(o.total_cents)+'?',
            message:'Si apre la pagina di pagamento Stripe. In questa versione di prova Stripe è in modalità test: non viene addebitato denaro reale.'+
              (counterPrice?' Se preferisci, puoi pagare al banco al ritiro: '+counterPrice.split(' · ')[1]+'.':''),
            confirmLabel:'Vai al pagamento'})){
            return;
          }
          stripe.disabled=true;
          const key=stripeAttemptKeys.get(o.id)||crypto.randomUUID();
          stripeAttemptKeys.set(o.id,key);
          try{
            const {data,error}=await client.functions.invoke('stripe-checkout-individual',{
              body:{order_id:o.id,request_key:key}
            });
            if(error)throw await paymentError(error);
            if(data?.error)throw new Error(data.error);
            if(!data?.checkout_url||
                !data.checkout_url.startsWith('https://checkout.stripe.com/')){
              throw new Error('URL Stripe non verificato: transazione interrotta');
            }
            window.location.assign(data.checkout_url);
          }catch(err){
            report(feedback,'Pagamento non avviato: '+friendlyError(err,'il pagamento online non è disponibile.'),true);
            stripe.disabled=false;
          }
        });
        primary.append(stripe);
      }
      const reorder=elem('button','Riordina','button button-outline button-small');reorder.type='button';
      reorder.addEventListener('click',()=>{
        if(context.barId!==o.bar_id)return report(feedback,'Seleziona prima nel menu il bar di questo ordine.',true);
        const next=(o.order_items||[]).map(i=>({product_id:i.product_id,quantity:i.quantity}));
        try{cartSummary(next,context.products);changeCart(next);location.hash='menu';renderCart();cartDialog.showModal();}catch(error){report(feedback,error.message,true);}
      });
      if(o.status==='confirmed'&&o.payment_status==='due'){
        const cancel=elem('button','Annulla ordine','button button-danger-outline button-small');
        cancel.type='button';
        cancel.addEventListener('click',async()=>{
          if(!await confirmDialog({title:'Annullare l’ordine #'+o.display_no+'?',message:'L’annullamento è definitivo.',confirmLabel:'Annulla ordine',cancelLabel:'Indietro',danger:true}))return;
          cancel.disabled=true;
          const result=await client.rpc('cancel_individual_order',{p_order_id:o.id});
          if(result.error){report(feedback,result.error.message,true);cancel.disabled=false;return;}
          await loadOrders();
        });secondary.append(cancel);
      }
      const help=elem('button','Richiedi assistenza','button button-ghost button-small');
      help.type='button';
      help.addEventListener('click',()=>{
        window.dispatchEvent(new CustomEvent('breakapp:support-order',{
          detail:{schoolId:o.school_id,orderId:o.id}
        }));
      });
      secondary.prepend(reorder);secondary.append(help);
      if(primary.childElementCount)box.append(primary);
      if(open){
        const more=elem('details','','order-more');more.append(elem('summary','Altre azioni'),secondary);box.append(more);
      }else box.append(secondary);
      history.append(box);
    }
    if(!history.childElementCount){
      const empty=elem('div','','empty-state');
      const link=elem('a','Apri il menu','button button-primary');link.href='#menu';
      empty.append(elem('strong','Nessun ordine'),elem('p','Le prenotazioni che fai dal menu compaiono qui, con il QR per il ritiro.'),link);
      history.append(empty);
    }
    // Unread notices about an order sit on its card (annullato, spostato…),
    // not in a second list. Seeing them here counts as reading them.
    const orderIds=(data||[]).map(o=>o.id);
    if(orderIds.length){
      const n=await client.from('customer_notifications')
        .select('id,order_id,message,event_type,created_at,read_at')
        .eq('user_id',user.id).in('order_id',orderIds).is('read_at',null)
        .order('created_at',{ascending:false}).limit(40);
      const latest=new Map();
      for(const row of n.error?[]:usefulNotices(n.data))if(!latest.has(row.order_id))latest.set(row.order_id,row);
      for(const [orderId,row] of latest){
        const card=history.querySelector(`[data-order-id="${CSS.escape(orderId)}"]`);
        if(!card)continue;
        const note=elem('p',row.message,'order-notice');note.setAttribute('role','note');
        card.querySelector('.order-card-head')?.after(note);
      }
      shownOrderNotices=(n.data||[]).map(row=>row.id);
      void markShownNoticesRead();
    }
    if(feedback.dataset.type!=='error'&&/^Caricamento/.test(feedback.textContent))report(feedback,'');
  }
  // Banco: ogni tocco su un pulsante del biglietto fa tutto il passaggio.
  // Per UNDO_MS il biglietto mostra «Annulla»: un tocco sbagliato non parte.
  const pendingTaps=new Map();
  let schoolBps=new Map(),scanView=null;
  function pendingCashFor(orderId){
    return cashRefunds.filter(x=>x.order_id===orderId).reduce((n,x)=>n+Number(x.amount_cents||0),0);
  }
  async function runTap(o,act){
    switch(act.key){
      case 'cash':case 'pos':case 'deliver':return handOver(client,o,act.method);
      case 'group-cash':case 'group-pos':case 'group-deliver':{
        if(!scanValid(groupScans.get(o.group_order_id)))return {ok:false,message:'Il QR del coordinatore è scaduto: scansionalo di nuovo.'};
        const result=await groupHandOver(client,o,act.method);
        if(result.ok)groupScans.delete(o.group_order_id);
        return result;
      }
      case 'group-ready':{
        const {error}=await client.rpc('advance_group_order',{p_group_order_id:o.group_order_id,p_next:'ready'});
        return error&&!/transizione/i.test(error.message||'')?{ok:false,message:groupCounterError(error)}:{ok:true};
      }
      case 'ready':case 'preparing':{
        const {error}=await client.rpc('advance_individual_order',{p_order_id:o.id,p_next:act.key});
        return error&&!/transizione/i.test(error.message||'')?{ok:false,message:counterError(error)}:{ok:true};
      }
      case 'give-back':{
        const session=await ensureCashSession(o.school_id,o.bar_id,null);
        if(!session)return {ok:false,message:'Contanti non registrati: serve la cassa aperta.'};
        const outcome=await returnCashNow(client,o.id,'Rimborso al banco');
        if(!(outcome.returned>0))return {ok:false,message:cashOutcomeText(outcome)};
        await markReceiptsIssued(client,o.id);
        return {ok:true,note:'Batti il reso di '+formatEuro(outcome.returned)+' sul registratore.'};
      }
      default:return {ok:true};
    }
  }
  function finishTap(o,state){
    pendingTaps.delete(o.id);
    if(state.ok){
      if(state.note)report(staffFeedback,state.note);
      else if(staffFeedback.dataset.type==='error')report(staffFeedback,'');
    }else report(staffFeedback,state.message,true);
    scanView?.done?.(o.id);
    void fetchStaffOrders();
  }
  function commitTap(o){
    const tap=pendingTaps.get(o.id);
    if(!tap||tap.state!=='waiting')return;
    clearTimeout(tap.timer);tap.state='running';redrawTicket(o.id);
    runTap(o,tap.act).then(result=>finishTap(o,result),error=>finishTap(o,{ok:false,message:counterError(error)}));
  }
  function startTap(o,act,{instant=false}={}){
    if(pendingTaps.has(o.id))return;
    // Le azioni di soli stati (Pronto) non toccano soldi: partono subito.
    if(act.key==='group-scan'){document.querySelector('#staff-scan-open')?.click();return;}
    if(instant||['ready','preparing','group-ready'].includes(act.key)){
      pendingTaps.set(o.id,{act,state:'running'});redrawTicket(o.id);
      runTap(o,act).then(result=>finishTap(o,result),error=>finishTap(o,{ok:false,message:counterError(error)}));
      return;
    }
    const tap={act,state:'waiting',timer:setTimeout(()=>commitTap(o),UNDO_MS)};
    pendingTaps.set(o.id,tap);redrawTicket(o.id);
  }
  function undoTap(orderId){
    const tap=pendingTaps.get(orderId);
    if(!tap||tap.state!=='waiting')return;
    clearTimeout(tap.timer);pendingTaps.delete(orderId);redrawTicket(orderId);
    scanView?.done?.(orderId,{undone:true});
  }
  // Se la pagina va in secondo piano, i tocchi in attesa partono subito.
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)return;
    for(const [id] of pendingTaps){const o=staffOrders.find(x=>x.id===id)||scanView?.order;if(o?.id===id)commitTap(o);}
  });
  function renderTicket(o,{closed=false}={}){
    const box=elem('article','','order-card staff-order-card');
    box.dataset.status=o.status;box.dataset.orderId=o.id;
    const pay=paymentState(o,{staff:true});
    box.dataset.payment=pay.tone;
    const group=isGroupTicket(o);
    box.setAttribute('aria-label',group?'Ordine di gruppo '+o.title:'Ordine '+o.display_no);
    const top=elem('div','','ticket-head');
    if(group){
      box.classList.add('staff-group-card');
      const name=elem('h4','','ticket-no ticket-group');
      name.append(elem('span','Gruppo','ticket-group-tag'),document.createTextNode(' '+o.title));
      top.append(name,elem('span',slotLabel(o),'ticket-slot'));
    }else top.append(elem('h4',`#${o.display_no}`,'ticket-no'),elem('span',slotLabel(o),'ticket-slot'));
    box.append(top);
    if(group&&GROUP_ACTIVE.includes(o.status))box.append(elem('p',scanValid(groupScans.get(o.group_order_id))
      ?'QR letto: consegna tutto al coordinatore.':'Ritiro unico: serve il QR del coordinatore.','ticket-note'));
    const ul=elem('ul','','ticket-items');
    (o.order_items||[]).forEach(x=>{const li=elem('li');li.append(elem('b',x.quantity+'×'),document.createTextNode(' '+x.product_name));ul.append(li);});
    box.append(ul);
    const foot=elem('div','','ticket-foot');
    const partly=group&&Number(o.due_cents)>0&&Number(o.due_cents)<Number(o.total_cents);
    foot.append(elem('strong',formatEuro(o.total_cents),'ticket-total'),badge(partly?'Mancano '+formatEuro(o.due_cents):pay.label,pay.tone));
    if(closed||!ACTIVE.includes(o.status))foot.append(elem('span',orderStatusLabel(o.status),'staff-status staff-status--'+o.status));
    box.append(foot);
    const tap=pendingTaps.get(o.id);
    if(tap){
      box.classList.add('is-pending');
      const bar=elem('div','','ticket-undo');bar.setAttribute('role','status');
      if(tap.state==='waiting'){
        bar.style.setProperty('--undo-ms',UNDO_MS+'ms');
        const what=group?groupPendingText(o,tap.act):pendingText(o,tap.act);
        bar.append(elem('span',what,'ticket-undo-text'));
        const undo=elem('button','Annulla','button button-outline button-small ticket-undo-button');
        undo.type='button';undo.setAttribute('aria-label','Annulla: '+what);
        undo.addEventListener('click',()=>undoTap(o.id));
        bar.append(undo);
      }else bar.append(elem('span','Registrazione…','ticket-undo-text'));
      box.append(bar);
      return box;
    }
    const acts=group?groupTicketActions(o,{scanned:scanValid(groupScans.get(o.group_order_id))})
      :ticketActions(o,{bps:schoolBps.get(o.school_id),pendingCashCents:pendingCashFor(o.id)});
    if(acts.length){
      const main=elem('div','','order-actions');
      const extra=elem('div','','order-actions order-actions--small');
      for(const act of acts){
        const button=elem('button',act.label,act.primary?'button button-primary':act.small?'button button-ghost button-small':'button button-outline');
        button.type='button';button.dataset.action=act.key;
        if(act.key==='refund'){
          button.setAttribute('aria-label','Rimborsa ordine numero '+o.display_no);
          button.addEventListener('click',()=>openRefund(o));
        }else{
          button.setAttribute('aria-label',act.label+' · '+(group?'gruppo '+o.title:'ordine '+o.display_no));
          button.addEventListener('click',event=>{
            startTap(o,act);
            // Da tastiera: il cursore torna sulla ricerca per il prossimo numero.
            if(event.detail===0&&!scanView)document.querySelector('#staff-search')?.focus();
          });
        }
        (act.small?extra:main).append(button);
      }
      if(main.childElementCount)box.append(main);
      if(extra.childElementCount)box.append(extra);
    }
    return box;
  }
  function redrawTicket(orderId){
    for(const node of document.querySelectorAll(`.staff-order-card[data-order-id="${orderId}"]`)){
      const o=(scanView?.order?.id===orderId&&scanView.container.contains(node))?scanView.order:staffOrders.find(x=>x.id===orderId);
      if(o)node.replaceWith(renderTicket(o,{closed:node.closest('[data-stage="closed"]')!==null}));
    }
  }
  // Ordine trovato con il QR o il numero: si mostra nello scanner con gli
  // stessi pulsanti del banco. Dopo il tocco lo scanner riprende da solo.
  window.addEventListener('breakapp:counter-scan',async event=>{
    const {orderId,groupToken,container,done}=event.detail||{};
    if(groupToken&&container){void scanGroup(groupToken,container,done);return;}
    if(!orderId||!container)return;
    const {data,error}=await client.from('orders').select(STAFF_FIELDS).eq('id',orderId).maybeSingle();
    if(error||!data){container.replaceChildren(elem('p','Ordine non disponibile.','feedback'));return;}
    if(!schoolBps.has(data.school_id))await loadSchoolBps([data.school_id]);
    scanView={order:data,container,done};
    container.replaceChildren(renderTicket(data,{closed:!ACTIVE.includes(data.status)}));
    container.querySelector('.order-actions .button-primary')?.focus();
  });
  window.addEventListener('breakapp:counter-scan-closed',()=>{
    // Chiudendo lo scanner il tocco in attesa parte subito.
    const order=scanView?.order;scanView=null;
    if(order&&pendingTaps.get(order.id)?.state==='waiting')commitTap(order);
  });
  async function loadSchoolBps(ids){
    const {data}=await client.from('schools').select('id,counter_discount_bps').in('id',ids);
    for(const row of data||[])schoolBps.set(row.id,Number(row.counter_discount_bps||0));
  }
  // Ordini di gruppo: stessi biglietti e stesse code degli ordini singoli.
  // La lettura del QR del coordinatore vale 10 minuti (regola del server).
  const groupScans=new Map();
  const GROUP_CLOSED=['delivered','cancelled','no_show'];
  async function loadGroupTickets(schools,visibility){
    const lists=await Promise.all(schools.map(school=>client.rpc('list_staff_group_orders',{p_school:school,p_bar:null})
      .then(r=>({school,rows:Array.isArray(r.data)?r.data:[],error:r.error}))));
    const wanted=lists.flatMap(({school,rows})=>rows.map(row=>({...row,school_id:row.school_id||school})))
      .filter(row=>visibility==='closed'?GROUP_CLOSED.includes(row.status):visibility==='active'?GROUP_ACTIVE.includes(row.status):true)
      .slice(0,60);
    if(!wanted.length)return [];
    const windowIds=[...new Set(wanted.map(row=>row.pickup_window_id).filter(Boolean))];
    const [details,windows]=await Promise.all([
      Promise.all(wanted.map(row=>GROUP_ACTIVE.includes(row.status)
        ?client.rpc('group_order_details',{p_group_order_id:row.id}).then(r=>r.error?null:r.data):null)),
      windowIds.length?client.from('pickup_windows').select('id,service_date,starts_at,ends_at').in('id',windowIds).then(r=>r.data||[]):[]
    ]);
    const byId=new Map((windows||[]).map(w=>[w.id,w]));
    return wanted.map((row,i)=>groupTicket(row,details[i],byId.get(row.pickup_window_id)));
  }
  async function scanGroup(raw,container,done){
    const token=parseGroupToken(raw);
    if(!token){container.replaceChildren(elem('p','QR del gruppo non valido.','feedback'));done?.();return;}
    container.replaceChildren(elem('p','Controllo il gruppo…','feedback'));
    const {data,error}=await client.rpc('scan_group_pickup',{p_pickup_token:token});
    if(error||!data?.id){container.replaceChildren(elem('p',groupCounterError(error||'QR non accessibile'),'feedback'));done?.();return;}
    groupScans.set(data.id,data.lease_expires_at||new Date(Date.now()+600000).toISOString());
    const [details,summary]=await Promise.all([
      client.rpc('group_order_details',{p_group_order_id:data.id}).then(r=>r.data),
      Promise.resolve(staffOrders.find(o=>o.group_order_id===data.id))
    ]);
    let ticket=summary;
    if(details){
      let window=summary?.pickup_windows||null;
      if(!window&&details.pickup_window_id){
        const {data:w}=await client.from('pickup_windows').select('id,service_date,starts_at,ends_at').eq('id',details.pickup_window_id).maybeSingle();
        window=w||null;
      }
      ticket=groupTicket({id:data.id,title:summary?.title,status:details.status,total_cents:details.total_cents,created_at:summary?.created_at},details,window);
      const at=staffOrders.findIndex(o=>o.id===ticket.id);
      if(at>=0)staffOrders[at]=ticket;else staffOrders.push(ticket);
    }
    if(!ticket){container.replaceChildren(elem('p','Gruppo non disponibile.','feedback'));done?.();return;}
    scanView={order:ticket,container,done};
    container.replaceChildren(renderTicket(ticket,{closed:!GROUP_ACTIVE.includes(ticket.status)}));
    container.querySelector('.order-actions .button-primary')?.focus();
    drawStaff();
  }
  async function fetchStaffOrders(){
    if(!user||!staffSchools.length)return;
    const generation=++staffFetchSequence,actor=user.id;
    const schools=staffContextSchool&&staffSchools.includes(staffContextSchool)
      ?[staffContextSchool]:[...staffSchools];
    // Never let newer closed orders push an older, still-open order out of the
    // Banco list. Query server-side by status and read multiple RLS-scoped pages.
    const active=['confirmed','preparing','ready'];
    const closed=['delivered','no_show','cancelled'];
    const visibility=staffVisibilityFilter.value;
    const groups=visibility==='active'?[active]:visibility==='closed'?[closed]:[active,closed];
    const orders=[],seen=new Set();
    let omitted=0;
    for(const statuses of groups){
      let total=null,loaded=0;
      for(let page=0;page<STAFF_MAX_PAGES;page++){
        const offset=page*STAFF_PAGE_SIZE;
        const {data,error,count}=await client.from('orders')
          .select(STAFF_FIELDS,{count:'exact'})
          .in('school_id',schools).in('status',statuses)
          .order('created_at',{ascending:false}).order('id',{ascending:false})
          .range(offset,offset+STAFF_PAGE_SIZE-1);
        if(generation!==staffFetchSequence||user?.id!==actor)return;
        if(error){
          report(staffFeedback,'Impossibile aggiornare il banco: '+error.message,true);
          return;
        }
        total=Number.isFinite(count)?count:total;
        for(const order of data||[]){
          if(seen.has(order.id))continue;
          seen.add(order.id);orders.push(order);
        }
        loaded+=data?.length||0;
        if(!data?.length||data.length<STAFF_PAGE_SIZE||total!==null&&loaded>=total)break;
      }
      if(total!==null && loaded<total)omitted+=total-loaded;
    }
    // Conclusi degli ultimi due giorni: servono a trovare subito un ordine da
    // rimborsare cercandone il numero, anche nella vista «Da gestire».
    if(visibility==='active'){
      const since=new Date(Date.now()-2*86400000).toISOString();
      const {data}=await client.from('orders').select(STAFF_FIELDS)
        .in('school_id',schools).in('status',closed).gte('created_at',since)
        .order('created_at',{ascending:false}).limit(STAFF_PAGE_SIZE);
      if(generation!==staffFetchSequence||user?.id!==actor)return;
      for(const order of data||[])if(!seen.has(order.id)){seen.add(order.id);orders.push(order);}
    }
    const missingBps=schools.filter(id=>!schoolBps.has(id));
    if(missingBps.length)await loadSchoolBps(missingBps);
    if(generation!==staffFetchSequence||user?.id!==actor)return;
    const groupTickets=await loadGroupTickets(schools,visibility);
    if(generation!==staffFetchSequence||user?.id!==actor)return;
    staffOrders=orders.concat(groupTickets);
    updateSlotFilter();drawStaff();
    if(omitted>0)
      report(staffFeedback,'ATTENZIONE: '+omitted+
        ' ordini non sono ancora visibili in questo elenco. Non considerare completa la lista: consulta i report e avvisa l’Admin; riduci la fascia e aggiorna.',true);
    else{
      // Toglie solo l'avviso di lista incompleta: gli esiti dei tocchi restano visibili.
      if(/^ATTENZIONE: /.test(staffFeedback.textContent))report(staffFeedback,'');
      staffLiveStatus.title='Ultimo aggiornamento alle '+new Intl.DateTimeFormat('it-IT',{hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date());
    }
    await loadCashRefunds();
    void refreshCashState();
  }
  async function loadCashRefunds(){
    const version=++cashRefundVersion;
    if(!user||!staffSchools.length){
      cashRefunds=[];drawCashRefunds();return;
    }
    const actor=user.id;
    const schools=staffContextSchool&&staffSchools.includes(staffContextSchool)
      ?[staffContextSchool]:staffSchools;
    const results=await Promise.all(schools.map(schoolId=>
      client.rpc('list_staff_pending_cash_refunds',{p_school:schoolId})
    ));
    if(version!==cashRefundVersion||user?.id!==actor)return;
    const failure=results.find(result=>result.error);
    if(failure){
      cashRefunds=[];drawCashRefunds();
      report(cashRefundFeedback,'Impossibile leggere le restituzioni: '+failure.error.message,true);
      return;
    }
    cashRefunds=results.flatMap(result=>Array.isArray(result.data?.items)?result.data.items:[])
      .filter(obligation=>obligation.status==='pending'&&staffSchools.includes(obligation.school_id));
    // Soldi ancora da dare: l'ordine compare in cima al banco con il suo pulsante.
    const missing=[...new Set(cashRefunds.map(x=>x.order_id).filter(id=>id&&!staffOrders.some(o=>o.id===id)))];
    if(missing.length){
      const {data}=await client.from('orders').select(STAFF_FIELDS).in('id',missing.slice(0,50));
      if(version!==cashRefundVersion||user?.id!==actor)return;
      for(const order of data||[])if(!staffOrders.some(o=>o.id===order.id))staffOrders.push(order);
    }
    const remaining=results.reduce((n,r)=>n+Math.max(0,Number(r.data?.total||0)-200),0);
    if(results.some(r=>r.data?.has_more)){
      report(cashRefundFeedback,'Attenzione: '+remaining+
        ' restituzioni aggiuntive non sono visualizzate. Contatta l’Admin per la riconciliazione completa.',true);
    }else cashRefundFeedback.textContent='';
    drawCashRefunds();
    drawStaff();
  }
  function drawCashRefunds(){
    cashRefundList.replaceChildren();
    const panel=document.querySelector('#staff-cash-refunds-panel');
    // Gli ordini singoli stanno in cima al banco: qui restano gruppi e casi senza ordine.
    const rest=cashRefunds.filter(x=>!x.order_id||!staffOrders.some(o=>o.id===x.order_id));
    if(!rest.length){
      cashRefundList.append(elem('p','Nessuna restituzione al banco da registrare.'));
      if(panel)panel.hidden=!cashRefundFeedback.textContent;
      return;
    }
    if(panel)panel.hidden=false;
    for(const obligation of rest){
      const order=staffOrders.find(x=>x.id===obligation.order_id);
      const title=order?'Ordine #'+order.display_no:
        obligation.group_order_id?'Ordine di gruppo':'Ordine concluso non presente negli ultimi 100';
      const box=elem('article','','order-card');
      box.append(
        elem('h4',title+' · '+formatEuro(obligation.amount_cents)),
        elem('p','Restituzione ancora da effettuare. Il sistema non può accreditare automaticamente contanti o pagamenti del POS esterno.'),
        elem('p','Motivo: '+(obligation.reason||'non specificato'))
      );
      const button=elem('button','Registra restituzione','button button-outline button-small');
      button.type='button';
      button.addEventListener('click',()=>{
        if(!user||!staffSchools.includes(obligation.school_id))return;
        selectedCashRefund=obligation;
        cashReturnForm.reset();
        cashReturnFeedback.textContent='';cashShiftHelp.hidden=true;cashGoCash.hidden=true;
        cashReturnSubmit.disabled=false;
        cashReturnSummary.textContent=title+' · '+formatEuro(obligation.amount_cents)+
          '. Conferma soltanto dopo aver restituito realmente il denaro e verificato la cassa.';
        cashReturnDialog.showModal();
        cashReturnReason.focus();
        void checkCashRefundShift(obligation,order?.bar_id||null);
      });
      box.append(button);
      cashRefundList.append(box);
    }
  }
  function updateSlotFilter(){
    const previous=staffSlotFilter.value;
    const slots=availableSlots(staffOrders.filter(o=>!staffContextSchool||o.school_id===staffContextSchool));
    staffSlotFilter.replaceChildren(new Option('Tutte le fasce','all'),
      ...slots.map(s=>new Option(s.label,s.key)));
    staffSlotFilter.value=slots.some(s=>s.key===previous)?previous:'all';
  }
  function drawProduction(){
    staffProduction.replaceChildren();
    const scoped=staffOrders.filter(o=>!staffContextSchool||o.school_id===staffContextSchool);
    const totals=productionTotals(scoped,{slot:staffSlotFilter.value});
    const count=totals.reduce((sum,p)=>sum+p.quantity,0);
    staffProductionTotal.textContent=count+' '+(count===1?'pezzo':'pezzi');
    if(!totals.length){
      staffProduction.append(elem('p','Nessun prodotto in attesa di preparazione.','staff-empty'));
      return;
    }
    for(const item of totals){
      const row=elem('div','','staff-production-item');
      row.append(elem('strong',item.name),elem('span',String(item.quantity),'staff-production-count'));
      staffProduction.append(row);
    }
  }
  const laneTabs=document.querySelector('#staff-lane-tabs');
  const compactStaffMedia=matchMedia('(max-width: 1023px)');
  // On phones the production summary starts collapsed above the queue.
  if(matchMedia('(max-width: 1279px)').matches)document.querySelector('#staff-production-panel')?.removeAttribute('open');
  // Telefono e tablet: di base una sola coda con tutti gli ordini da consegnare,
  // cosi' non si cambia scheda per incassare. Le schede restano come filtro.
  let selectedLane='all';
  function laneStages(){
    const scoped=staffOrders.filter(o=>!staffContextSchool||o.school_id===staffContextSchool);
    const visibility=staffVisibilityFilter.value;
    const search=document.querySelector('#staff-search').value.trim();
    // Con una ricerca si vedono anche i conclusi recenti: il rimborso e' a un tocco.
    let stages=boardOrders(scoped,{slot:staffSlotFilter.value,visibility:search&&visibility==='active'?'all':visibility,search});
    const owed=scoped.filter(o=>!ACTIVE.includes(o.status)&&pendingCashFor(o.id)>0);
    stages=stages.map(stage=>stage.key==='closed'?{...stage,orders:stage.orders.filter(o=>!owed.includes(o))}:stage)
      .filter(stage=>stage.key!=='closed'||visibility!=='active'||stage.orders.length);
    if(compactStaffMedia.matches&&visibility!=='closed'){
      const queue=stages.filter(s=>s.key!=='closed').flatMap(s=>s.orders)
        .sort((a,b)=>slotLabel(a)===slotLabel(b)?Number(a.display_no)-Number(b.display_no):String(a.pickup_windows?.service_date+a.pickup_windows?.starts_at).localeCompare(String(b.pickup_windows?.service_date+b.pickup_windows?.starts_at)));
      stages.unshift({key:'all',label:'Tutti',orders:queue});
    }
    return {stages,owed:visibility==='closed'?[]:owed,search};
  }
  function drawLaneTabs(stages,search){
    laneTabs.replaceChildren();
    const visible=stages;
    if(!visible.some(stage=>stage.key===selectedLane))selectedLane=visible[0]?.key||'all';
    staffList.dataset.lane=selectedLane;
    laneTabs.hidden=visible.length<2||Boolean(search);
    for(const stage of visible){
      const tab=elem('button','');tab.type='button';tab.setAttribute('role','tab');
      tab.id='staff-lane-tab-'+stage.key;
      tab.setAttribute('aria-selected',String(stage.key===selectedLane));
      tab.tabIndex=stage.key===selectedLane?0:-1;
      tab.append(document.createTextNode(stage.label),elem('span',String(stage.orders.length),'count-pill'));
      tab.addEventListener('click',()=>{selectedLane=stage.key;drawStaff();document.getElementById(tab.id)?.focus();});
      tab.addEventListener('keydown',event=>{
        if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
        const index=visible.indexOf(stage)+(event.key==='ArrowRight'?1:-1);
        const next=visible[(index+visible.length)%visible.length];
        selectedLane=next.key;drawStaff();document.getElementById('staff-lane-tab-'+next.key)?.focus();
      });
      laneTabs.append(tab);
    }
  }
  function drawLane(stage,list){
    const lane=elem('section','','staff-board-lane');
    lane.dataset.stage=stage.key;
    lane.setAttribute('aria-label',stage.label);
    if(stage.key!=='owed'){lane.setAttribute('role','tabpanel');lane.setAttribute('aria-labelledby','staff-lane-tab-'+stage.key);}
    const head=elem('div','','staff-lane-header');
    head.append(elem('h3',stage.label),elem('span',String(stage.orders.length),'staff-count'));
    lane.append(head);
    const orders=elem('div','','staff-lane-orders');
    for(const o of stage.orders)orders.append(renderTicket(o,{closed:stage.key==='closed'}));
    if(!stage.orders.length)orders.append(elem('p',stage.key==='all'||stage.key==='pending'?'Nessun ordine da consegnare.':'Nessun ordine in questo stato.','staff-empty'));
    lane.append(orders);list.append(lane);
    return stage.orders.length;
  }
  function drawStaff(){
    staffList.replaceChildren();
    drawProduction();
    const {stages,owed,search}=laneStages();
    staffList.dataset.view=stages.some(s=>s.key==='closed')&&staffVisibilityFilter.value!=='closed'?'all':staffVisibilityFilter.value;
    drawLaneTabs(stages,search);
    let shown=0;
    if(owed.length)shown+=drawLane({key:'owed',label:'Soldi da dare al cliente',orders:owed},staffList);
    for(const stage of stages){
      // Un telefono mostra una coda per volta (tutte, se si sta cercando).
      if(compactStaffMedia.matches&&!search&&stage.key!==selectedLane)continue;
      if(compactStaffMedia.matches&&search&&stage.key!=='all'&&stage.key!=='closed')continue;
      if(!compactStaffMedia.matches&&stage.key==='all')continue;
      shown+=drawLane(stage,staffList);
    }
    if(!shown&&search){
      staffList.replaceChildren(elem('p','Nessun ordine con «'+search+'».','staff-empty'));
    }
    if(scanView?.order){
      const fresh=staffOrders.find(o=>o.id===scanView.order.id);
      if(fresh&&!pendingTaps.has(fresh.id)){scanView.order=fresh;scanView.container.replaceChildren(renderTicket(fresh,{closed:!ACTIVE.includes(fresh.status)}));}
    }
  }
  compactStaffMedia.addEventListener?.('change',drawStaff);
  async function checkStaff(){
    const attempt=++staffAuthVersion,actor=user?.id;
    stopStaffFeed();
    staffFetchSequence++;
    staffSchools=[];staffPanel.hidden=true;
    cashRefundVersion++;cashRefunds=[];drawCashRefunds();
    if(!actor)return;
    const {data,error}=await client.from('school_memberships')
      .select('school_id,role_assignments(role_code)')
      .eq('user_id',actor).eq('membership_status','active');
    if(attempt!==staffAuthVersion||user?.id!==actor)return;
    if(error){
      report(staffFeedback,'Ruoli non verificabili: '+error.message,true);
      return;
    }
    const assurance=await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if(attempt!==staffAuthVersion||user?.id!==actor)return;
    const adminVerified=!assurance.error&&assurance.data.currentLevel==='aal2';
    staffSchools=[...new Set((data||[]).filter(m=>
      (m.role_assignments||[]).some(r=>r.role_code==='bartender'||
        (r.role_code==='school_admin'&&adminVerified))
    ).map(m=>m.school_id))];
    baristaSchools=[...new Set((data||[]).filter(m=>(m.role_assignments||[]).some(r=>r.role_code==='bartender')).map(m=>m.school_id))];
    staffPanel.hidden=!staffSchools.length;
    if(staffSchools.length){
      await fetchStaffOrders();
      if(attempt===staffAuthVersion&&user?.id===actor&&staffSchools.length)
        startStaffFeed();
    }else staffLiveStatus.textContent='Accesso staff non disponibile';
  }
  window.addEventListener('breakapp:workspace-context',event=>{
    const role=event.detail?.role||'customer';
    if(refundDialog.open)refundDialog.close();
    if(cashReturnDialog.open)cashReturnDialog.close();
    if(role!=='customer'){
      if(productDialog.open)productDialog.close();
      if(cartDialog.open)cartDialog.close();
      if(stepper.open)stepper.close();
    }
    staffContextSchool=event.detail?.schoolId||null;
    if(user&&staffSchools.length){
      updateSlotFilter();drawStaff();
      startStaffFeed();
      queueStaffRefresh();
    }
  });
  document.querySelector('#orders-refresh').addEventListener('click',()=>void loadOrders());
  document.querySelector('#staff-refresh').addEventListener('click',()=>void checkStaff());
  document.querySelector('#staff-search').addEventListener('input',drawStaff);
  // Numero + Invio: il pulsante principale di quell'ordine prende il focus,
  // quindi da tastiera la consegna e' «numero, Invio, Invio».
  document.querySelector('#staff-search').addEventListener('keydown',event=>{
    if(event.key!=='Enter')return;
    const wanted=event.currentTarget.value.trim().replace(/^#/,'');
    if(!/^\d+$/.test(wanted))return;
    event.preventDefault();
    const same=o=>String(o.display_no)===wanted&&(!staffContextSchool||o.school_id===staffContextSchool);
    const target=staffOrders.find(o=>same(o)&&ACTIVE.includes(o.status))||staffOrders.find(same);
    if(!target){report(staffFeedback,'Nessun ordine con numero '+wanted+'.',true);return;}
    drawStaff();
    const card=staffList.querySelector(`[data-order-id="${target.id}"]`);
    card?.scrollIntoView({block:'center'});
    card?.querySelector('.order-actions .button-primary, .order-actions .button-outline')?.focus();
  });
  document.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&
       !staffPanel.hidden&&!event.altKey){
      event.preventDefault();document.querySelector('#staff-search').focus();
    }
  });
  staffSlotFilter.addEventListener('change',drawStaff);
  staffVisibilityFilter.addEventListener('change',()=>{void fetchStaffOrders();});
  function setUser(next){
    const changed=user?.id!==next?.id;user=next;section.hidden=!user;
    if(!user){
        if(productDialog.open)productDialog.close();
      if(cartDialog.open)cartDialog.close();
      if(stepper.open)stepper.close();
      stopStaffFeed();staffFetchSequence++;staffAuthVersion++;
      staffSchools=[];baristaSchools=[];staffOrders=[];updateSlotFilter();drawStaff();
      for(const [,tap] of pendingTaps)clearTimeout(tap.timer);pendingTaps.clear();
      if(refundDialog.open)refundDialog.close();
      if(cashReturnDialog.open)cashReturnDialog.close();
      cashRefundVersion++;cashRefunds=[];drawCashRefunds();
      version++;enabled=false;windows=[];requestKey=null;
      staffPanel.hidden=true;cart=[];showCartBar();return;
    }
    if(changed){
      stopStaffFeed();staffFetchSequence++;staffAuthVersion++;
      staffSchools=[];staffPanel.hidden=true;
      cart=[];showCartBar();void fetchWindows();void loadOrders();void checkStaff();
    }
  }
  client.auth.onAuthStateChange((_event,session)=>queueMicrotask(()=>setUser(session?.user||null)));
  client.auth.getUser().then(({data,error})=>{if(!error)setUser(data?.user||null);});
}
