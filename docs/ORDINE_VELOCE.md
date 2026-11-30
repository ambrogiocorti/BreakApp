# Ordine veloce (cliente)

Obiettivo (Ambrogio, 30/11/2026): la prenotazione deve richiedere meno tocchi e
meno decisioni, senza togliere all'utente il controllo né cambiare le regole
confermate su fasce, pagamenti e posizione.

## Come funziona

- **Una sola fascia prenotabile = scelta saltata.** Se per il bar è disponibile
  una sola fascia di ritiro, la prenotazione va diritta al riepilogo
  («Passaggio 1 di 1 · Controlla e conferma»). La fascia è comunque mostrata nel
  riepilogo e «Indietro» riporta al carrello.
- **Più fasce = la più vicina già selezionata.** Con più fasce la scelta resta
  un passaggio reale, ma la fascia più vicina è preselezionata: bastano
  «Continua» e «Conferma». L'utente può sempre cambiarla.
- **Niente cambia lato regole.** Il server (`submit_promoted_order`) continua a
  riconvalidare fascia, disponibilità, prezzi e — dove la scuola la richiede —
  la posizione. Qui si decide solo quanti passaggi vede l'utente.

## Tocchi per prenotare (dopo aver aggiunto i prodotti)

| Caso | Prima | Dopo |
|---|---|---|
| Una sola fascia | Carrello → Scegli ritiro → Continua → Conferma (4) | Carrello → Scegli ritiro → Conferma (3) |
| Più fasce | Carrello → Scegli ritiro → scelgo fascia → Continua → Conferma (5) | Carrello → Scegli ritiro → Continua → Conferma (4, fascia preselezionata) |

La logica di avvio è isolata e testata in `src/js/features/orders/booking-flow.js`
(`bookingStart`). Vedi anche [BANCO_VELOCE.md](./BANCO_VELOCE.md) per il lato banco.
