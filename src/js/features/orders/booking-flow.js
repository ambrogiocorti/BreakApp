// Avvio della prenotazione dal carrello. Con una sola fascia prenotabile la
// scelta è obbligata: si salta il passaggio e si va diritti al riepilogo. Con
// più fasce si preseleziona comunque la più vicina (la prima, già ordinata dal
// server per data e ora), così bastano «Continua» e «Conferma».
// Il server riconvalida sempre la fascia scelta: qui si decide solo la UI.
export function bookingStart(windows, currentSlotId = '') {
  const list = Array.isArray(windows) ? windows.filter((w) => w && typeof w.id === 'string') : [];
  if (!list.length) return { slotId: currentSlotId || '', skipSlotStep: false };
  const keep = list.some((w) => w.id === currentSlotId);
  return { slotId: keep ? currentSlotId : list[0].id, skipSlotStep: list.length === 1 };
}
