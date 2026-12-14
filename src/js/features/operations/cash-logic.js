// Regole pure della cassa, testate senza browser.

// Motivo salvato con ogni incasso manuale (il server ne chiede almeno 10 caratteri).
export const INCOME_REASON='Incasso al banco';

// Motivi pronti per una chiusura che non torna: un tocco invece di scrivere.
export const CLOSE_REASONS=Object.freeze([
  'Contanti tolti per spese del bar',
  'Contanti portati via a fine turno',
  'Resto sbagliato'
]);

const LABELS={receipt:'Incasso ordine',deposit:'Incasso al banco',withdrawal:'Uscita',adjustment:'Rettifica Admin'};
export const entryLabel=kind=>LABELS[kind]||kind;

// Importi che la cassiera usa piu' spesso (dai suoi incassi al banco reali),
// al massimo quattro, dal piu' usato. Nessun importo inventato.
export function quickAmounts(entries,actorId,limit=4){
  const count=new Map();
  for(const e of entries||[]){
    if(e?.kind!=='deposit'||(actorId&&e.actor_id&&e.actor_id!==actorId))continue;
    const cents=Math.trunc(Number(e.amount_cents));
    if(!(cents>0))continue;
    count.set(cents,(count.get(cents)||0)+1);
  }
  return [...count].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,limit).map(([cents])=>cents);
}

// Differenza tra contati e attesi (null se non si e' ancora scritto nulla).
export function closeDifference(expectedCents,countedCents){
  if(countedCents===null||countedCents===undefined||!Number.isFinite(Number(countedCents)))return null;
  return Number(countedCents)-Number(expectedCents||0);
}
