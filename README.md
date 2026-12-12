# BreakApp

**La piattaforma digitale per organizzare e gestire il bar scolastico.**

BreakApp è una Progressive Web App (PWA) progettata per digitalizzare l'intero ciclo operativo di un bar scolastico: consultazione del catalogo, prenotazione dei prodotti, gestione degli ordini, preparazione, ritiro, cassa, magazzino e amministrazione. La piattaforma mette in relazione studenti e altri utenti autorizzati con il personale del bar e con l'amministrazione scolastica, attraverso un sistema di ruoli e permessi.

> **Stato del progetto — 12 dicembre 2026**
>
> BreakApp è un progetto funzionante in fase di sviluppo avanzato e validazione. Il repository comprende frontend, schema e migrazioni database, funzioni serverless, documentazione operativa e suite di test. È configurato un ambiente pilota riferito a ITSOS Marie Curie / Phil Bar. Questo non equivale ancora a una certificazione di idoneità per l'esercizio quotidiano in una scuola: alcuni servizi esterni, i pagamenti e i flussi fisici devono completare il collaudo operativo. I pagamenti live non sono abilitati.

<p align="center">
  <a href="https://ambrogiocorti.github.io/BreakApp/">Apri BreakApp</a>
  ·
  <a href="https://github.com/ambrogiocorti/BreakApp">Repository GitHub</a>
</p>

---

## Indice

- [1. Cos'è BreakApp](#1-cosè-breakapp)
- [2. Il problema e gli obiettivi](#2-il-problema-e-gli-obiettivi)
- [3. Come funziona](#3-come-funziona)
- [4. Ruoli e permessi](#4-ruoli-e-permessi)
- [5. Funzionalità](#5-funzionalità)
- [6. Architettura e tecnologie](#6-architettura-e-tecnologie)
- [7. Sicurezza e protezione dei dati](#7-sicurezza-e-protezione-dei-dati)
- [8. Test e qualità del software](#8-test-e-qualità-del-software)
- [9. Vantaggi](#9-vantaggi)
- [10. Limiti e criticità attuali](#10-limiti-e-criticità-attuali)
- [11. Cosa serve prima di adottarla in una scuola](#11-cosa-serve-prima-di-adottarla-in-una-scuola)
- [12. Roadmap consigliata](#12-roadmap-consigliata)
- [13. Installazione e sviluppo](#13-installazione-e-sviluppo)
- [14. Configurazione e pubblicazione](#14-configurazione-e-pubblicazione)
- [15. Struttura del repository](#15-struttura-del-repository)
- [16. Documentazione tecnica](#16-documentazione-tecnica)
- [17. Licenza e responsabilità](#17-licenza-e-responsabilità)

---

## 1. Cos'è BreakApp

BreakApp è una piattaforma web per la gestione del servizio bar all'interno di scuole, istituti e campus. Il progetto nasce per rendere più ordinato e tracciabile il servizio durante gli intervalli, riducendo la necessità di gestire manualmente prenotazioni, richieste, pagamenti, scorte e ritiri.

Non è soltanto un menu digitale o un sistema per inviare un ordine: l'obiettivo è coordinare i diversi momenti del servizio, dal momento in cui un utente sceglie un prodotto fino alla sua preparazione e consegna, mantenendo uno storico delle operazioni.

La piattaforma è sviluppata come applicazione web installabile. Può essere aperta da browser su computer, tablet e smartphone e, sui dispositivi compatibili, aggiunta alla schermata principale come un'applicazione.

### A chi si rivolge

- **Studenti e utenti del bar:** consultano il catalogo e prenotano prodotti.
- **Baristi:** ricevono e preparano gli ordini, gestiscono il banco e le operazioni di cassa.
- **Magazzinieri:** aggiornano le disponibilità e controllano le scorte.
- **Admin scuola:** configura il servizio e supervisiona le operazioni del proprio istituto.
- **Super Admin della piattaforma:** gestisce il livello centrale e l'attivazione delle scuole.

### Contesto attuale

L'istanza pilota presente nel progetto è riferita a **ITSOS Marie Curie**, con il bar scolastico Phil Bar a Cernusco sul Naviglio. Il repository è strutturato per un contesto multitenant, ma la configurazione operativa descritta nel progetto è attualmente concentrata su una sola scuola attiva. Le altre scuole dimostrative e i relativi account di prova sono stati rimossi dal database nel dicembre 2026.

---

## 2. Il problema e gli obiettivi

Un bar scolastico deve gestire molte richieste in un intervallo di tempo ristretto. Quando ordini, pagamenti, disponibilità e consegne sono gestiti con strumenti separati o procedure manuali, possono aumentare le code, gli errori e il carico di lavoro del personale.

BreakApp prova a risolvere questo problema attraverso un flusso digitale condiviso.

| Esigenza | Risposta prevista dalla piattaforma |
| --- | --- |
| Sapere quali prodotti sono disponibili | Catalogo e disponibilità aggiornati |
| Raccogliere gli ordini prima dell'intervallo | Prenotazione digitale con fascia di ritiro |
| Evitare sovrapposizioni e sovravendite | Gestione centralizzata delle disponibilità e delle allocazioni |
| Organizzare la preparazione | Coda operativa per il personale |
| Consegnare l'ordine corretto | Identificazione dell'ordine e supporto QR |
| Gestire pagamenti differenti | Flussi online e registrazione di contanti/POS esterno |
| Controllare le scorte | Funzioni dedicate al magazzino |
| Ricostruire le operazioni | Storico, movimenti e report |
| Coordinare più persone | Ordini di gruppo, coordinatore e ripartizione dei pagamenti |

### Obiettivi di progetto

1. **Semplificare l'esperienza dell'utente:** rendere l'ordine comprensibile e accessibile da dispositivi comuni.
2. **Organizzare il lavoro del personale:** offrire una coda operativa e strumenti distinti per banco, cassa e magazzino.
3. **Ridurre gli errori:** proteggere disponibilità, importi e transizioni di stato attraverso controlli lato server.
4. **Garantire tracciabilità:** mantenere uno storico delle operazioni rilevanti.
5. **Supportare la complessità scolastica:** gestire gruppi, classi, orari, chiusure e grandi ordini.
6. **Preparare una possibile estensione:** mantenere separati i dati e i ruoli delle diverse scuole.

---

## 3. Come funziona

Il flusso ordinario può essere rappresentato in sei passaggi.

1. **Accesso:** l'utente apre BreakApp e accede con il proprio account oppure utilizza, dove consentito, la modalità ospite.
2. **Scelta del bar e dei prodotti:** consulta il catalogo, le informazioni alimentari e le disponibilità.
3. **Conferma dell'ordine:** sceglie quantità e fascia di ritiro; il sistema verifica i vincoli applicabili.
4. **Gestione del pagamento:** l'ordine può prevedere un pagamento online oppure una modalità gestita al banco, secondo la configurazione del servizio.
5. **Preparazione:** il personale visualizza le richieste, gestisce eventuali problemi e prepara i prodotti.
6. **Ritiro:** l'utente identifica l'ordine, anche tramite QR quando previsto, e il personale registra la consegna.

### Ordini individuali

L'utente crea un ordine personale, seleziona i prodotti e conferma la richiesta. Le modifiche successive non devono compromettere automaticamente l'ordine originario: il sistema gestisce le transizioni e le eventuali differenze di prezzo attraverso operazioni controllate.

### Ordini di gruppo

BreakApp prevede gruppi con un coordinatore. I partecipanti possono contribuire al pagamento secondo le regole del gruppo; il coordinatore mantiene la responsabilità delle operazioni che richiedono una decisione comune. Il sistema tiene traccia dei pagamenti dei singoli partecipanti e delle eventuali differenze.

### Preparazione e ritiro

Il personale lavora da un'area dedicata. Le richieste sono ordinate secondo criteri operativi, tra cui fascia di ritiro e momento di creazione. Sono previsti controlli per evitare che una richiesta non ancora approvata riservi automaticamente le scorte.

### Eccezioni

Il flusso non si limita al caso ideale. Sono previsti meccanismi per gestire:

- prodotti terminati o scorte insufficienti;
- sostituzioni e rimozioni di prodotti;
- modifiche dell'ordine e variazioni di prezzo;
- ritardi e cambi di fascia;
- ordini non ritirati;
- chiusure straordinarie;
- rimborsi online e restituzioni in contanti;
- operazioni offline sottoposte a verifica.

---

## 4. Ruoli e permessi

BreakApp separa le responsabilità operative. L'assegnazione dei ruoli è gestita dal sistema e non deve dipendere da valori modificabili liberamente dal browser.

| Ruolo | Responsabilità principali |
| --- | --- |
| Cliente / Studente | Consulta il catalogo, effettua ordini, partecipa ai gruppi, segue lo stato delle richieste e consulta il proprio storico. |
| Ospite | Può accedere a un percorso semplificato tramite link privato; ha permessi più limitati rispetto a un account registrato. |
| Barista | Gestisce preparazione, approvazioni, ritiri, attività al banco e operazioni di cassa consentite. |
| Magazziniere | Gestisce scorte, conteggi e disponibilità dei prodotti. |
| Admin scuola | Configura il bar e supervisiona ordini, personale, report, chiusure, rimborsi e attività amministrative della propria scuola. |
| Super Admin | Gestisce il livello centrale della piattaforma e l'onboarding delle scuole. È un ruolo distinto da quello di cliente. |

### Separazione tra scuole

L'architettura prevede un contesto multitenant: i dati operativi sono associati alla scuola di appartenenza e le autorizzazioni devono impedire a un utente di consultare o modificare dati appartenenti a un altro istituto.

La separazione dei dati deve essere verificata anche attraverso test di accesso incrociato, non soltanto attraverso la presenza di schermate o menu differenti.

---

## 5. Funzionalità

Le funzionalità riportate di seguito sono ricavate dal codice, dalla documentazione tecnica e dai test presenti nel repository. La presenza di una funzione nel software non significa automaticamente che ogni servizio esterno necessario sia già configurato o che il flusso sia stato collaudato in un bar reale.

### 5.1 Catalogo e prodotti

- Gestione del catalogo del bar.
- Prezzi, descrizioni e immagini dei prodotti.
- Ingredienti e informazioni sugli allergeni.
- Disponibilità e scorte per giornata.
- Orari, fasce di ritiro e chiusure del servizio.
- Preferiti e riordino dallo storico, con nuova verifica di prezzi e disponibilità.
- Coupon, bundle e offerte con limiti di utilizzo.

### 5.2 Ordini individuali

- Creazione e conferma degli ordini.
- Gestione delle quantità e delle fasce di ritiro.
- Stato dell'ordine e passaggi operativi.
- Modifiche controllate e richieste di approvazione.
- Sostituzione o rimozione di prodotti.
- Gestione delle differenze di importo.
- Identificazione e ritiro tramite QR nei flussi previsti.
- Gestione delle richieste non ritirate e delle chiusure straordinarie.

### 5.3 Ordini di gruppo

- Creazione e gestione di gruppi.
- Inviti e partecipazione dei membri.
- Coordinatore con responsabilità specifiche.
- Conferma atomica dell'ordine di gruppo.
- Pagamenti ripartiti tra più partecipanti.
- Ritiro unitario da parte del coordinatore.
- Gestione di supplementi e sostituzioni.
- Storico e rendicontazione delle quote.

### 5.4 Grandi ordini

Sono previsti flussi specifici per richieste di grandi dimensioni:

- coda di richieste;
- gestione della presenza e delle priorità;
- riserva temporanea delle scorte dopo l'attivazione;
- approvazione e ripianificazione;
- gestione delle richieste non compatibili con le disponibilità.

### 5.5 Area Barista

- Coda delle richieste e gestione della preparazione.
- Presenza operativa del Barista e disponibilità per le approvazioni.
- Gestione di ritardi, sostituzioni e richieste da confermare.
- Gestione dei ritiri individuali e di gruppo.
- Operazioni di banco e registrazione delle vendite.
- Gestione dei turni di cassa e dei relativi movimenti.
- Consultazione delle operazioni da verificare.

### 5.6 Area Magazzino

- Aggiornamento delle disponibilità.
- Conteggi delle scorte effettive.
- Registrazione di quantità inferiori alle allocazioni, con motivazione.
- Storico delle variazioni.
- Gestione delle indisponibilità e delle proposte di sostituzione.

### 5.7 Area Admin scuola

- Configurazione del bar, del catalogo e del servizio.
- Gestione di orari, fasce e chiusure.
- Gestione del personale e delle autorizzazioni previste.
- Supervisione degli ordini e delle richieste da approvare.
- Report per scuola.
- Esportazione di dati in CSV, XLSX e PDF.
- Gestione di annunci e notifiche.
- Gestione delle chiusure di cassa e delle rettifiche.
- Avvio dei rimborsi degli ordini, con distinzione tra pagamenti online e restituzioni fisiche di contanti.

**Nota sui rimborsi:** il codice prevede l'avvio del rimborso da parte dell'Admin scuola e del Barista, anche partendo dall'ordine. La restituzione di contanti deve però essere registrata come movimento fisico con motivazione e secondo le regole di cassa previste. Un rimborso richiesto non è necessariamente un rimborso già completato.

### 5.8 Accesso ospite e onboarding

- Percorso ospite con identità dedicata.
- Link privato con token casuale e scadenza.
- Conservazione dell'hash del token nel database.
- Possibilità di collegare un'email di recupero secondo il flusso previsto.
- Onboarding di nuove scuole da parte del Super Admin.
- Importazione di elenchi di classi tramite CSV/XLSX, con limiti applicativi.
- Sospensione e riattivazione delle scuole senza cancellare lo storico.

L'accesso ospite non equivale a un account del personale e non conferisce automaticamente privilegi di coordinamento o amministrazione.

### 5.9 Pagamenti e rimborsi

L'integrazione prevista è basata su Stripe Connect, con flussi di checkout e webhook firmati.

Sono presenti componenti per:

- checkout individuale;
- checkout di gruppo;
- annullamento di checkout;
- ricezione e verifica degli eventi Stripe;
- rimborsi completi;
- ripartizione dei rimborsi tra i pagatori originali;
- riconciliazione delle operazioni online;
- registrazione separata di contanti e POS esterno.

**Stato importante:** il merchant Stripe della scuola pilota è stato collegato in ambiente di test, ma il collaudo end-to-end di pagamento, webhook e rimborso deve essere completato. Gli interruttori per i pagamenti live non sono abilitati. Non utilizzare la piattaforma per incassare denaro reale finché la procedura non è stata verificata e autorizzata.

### 5.10 Cassa e terminale condiviso

Il progetto include una modalità di terminale Barista condiviso, con archivio locale cifrato, gestione dell'operatore e coda di eventi offline sottoposti a verifica.

Il sistema distingue le operazioni effettivamente registrate da quelle ancora da riconciliare. Le operazioni ambigue o provenienti da dispositivi revocati non devono essere applicate automaticamente alla contabilità.

### 5.11 Notifiche

- Notifiche personali nell'applicazione.
- Preferenze di ricezione.
- Registrazione e revoca dei dispositivi.
- Infrastruttura Web Push basata su service worker e VAPID.
- Coda di invio, tentativi e gestione degli endpoint non più validi.

La consegna delle notifiche con browser chiuso dipende dalla configurazione delle chiavi VAPID, dello scheduler e dalle limitazioni del dispositivo e del browser. Il collaudo su telefoni fisici è ancora necessario.

### 5.12 Assistenza

È previsto un centro assistenza con ticket condivisi o privati, messaggi, cronologia e allegati. L'accesso alle informazioni personali e ai riferimenti di ordini e pagamenti deve rispettare il titolare del dato e le policy del database.

### 5.13 Funzioni non equivalenti a un sistema fiscale

BreakApp registra ordini, pagamenti e movimenti operativi, ma queste registrazioni non costituiscono automaticamente scontrini fiscali, fatture o documenti contabili ufficiali. Gli obblighi del soggetto che gestisce il bar restano separati dalla piattaforma.

---

## 6. Architettura e tecnologie

BreakApp adotta un'architettura web con frontend statico, servizi gestiti e logica sensibile eseguita lato server.

| Componente | Tecnologia | Ruolo |
| --- | --- | --- |
| Frontend | HTML, CSS, JavaScript ES Modules | Interfaccia e logica client |
| Build e sviluppo | Vite | Server locale, build e preview |
| Applicazione | PWA | Installazione e uso da dispositivi compatibili |
| Backend e database | Supabase | PostgreSQL, Auth, RLS, Storage e servizi collegati |
| Autenticazione | Supabase Auth | Sessioni, accesso e provider esterni configurabili |
| Logica serverless | Supabase Edge Functions | Operazioni privilegiate e integrazioni |
| Pagamenti | Stripe Connect | Checkout, webhook e rimborsi |
| Hosting attuale | GitHub Pages | Pubblicazione del frontend pilota |
| Test e automazione | GitHub Actions | Verifiche automatiche e pipeline |

### 6.1 Frontend

Il frontend è sviluppato con JavaScript moderno, HTML e CSS. Vite viene utilizzato per lo sviluppo, il controllo e la compilazione della versione pubblicabile.

La struttura è modulare, con codice suddiviso tra componenti di base e funzionalità applicative.

### 6.2 Backend e database

Supabase fornisce PostgreSQL e i servizi di autenticazione e archiviazione. Le regole di accesso ai dati sono implementate attraverso Row Level Security (RLS), funzioni e vincoli del database.

Le operazioni che richiedono privilegi elevati o l'accesso a segreti esterni sono demandate a funzioni server-side. Le chiavi privilegiate non devono essere incluse nel bundle del frontend.

### 6.3 Pagamenti

Stripe Connect viene utilizzato per collegare il soggetto che gestisce il bar alla piattaforma. La conferma dei pagamenti dipende dagli eventi ricevuti e verificati tramite webhook; la sola risposta del browser non è sufficiente per considerare un pagamento completato.

### 6.4 PWA e service worker

Il manifest e il service worker permettono le funzionalità tipiche di una PWA, come installazione, gestione della cache e notifiche push supportate dal browser.

Le capacità offline sono limitate e non devono essere confuse con una modalità completa di funzionamento senza rete.

### 6.5 Modello multitenant

Il database associa le operazioni alla scuola di riferimento. Le policy devono garantire l'isolamento tra istituti, ruoli e utenti, anche in presenza di richieste manipolate o accessi diretti alle API.

---

## 7. Sicurezza e protezione dei dati

La sicurezza è una parte essenziale del progetto, soprattutto perché il contesto scolastico può coinvolgere studenti minorenni e dati relativi alle abitudini di acquisto.

Le misure tecniche presenti nel repository includono:

- autenticazione gestita da Supabase Auth;
- sessioni OAuth con PKCE per i provider configurati;
- ruoli e appartenenze conservati lato database;
- Row Level Security sulle tabelle interessate;
- controlli server-side sulle operazioni sensibili;
- separazione dei dati per scuola;
- protezione delle funzioni amministrative tramite autenticazione e verifiche aggiuntive;
- supporto TOTP per gli accessi amministrativi previsti;
- token ospite casuali, con hash conservato lato server;
- webhook Stripe verificati tramite firma;
- chiavi e segreti riservati esclusi dalle variabili pubbliche del frontend;
- terminale offline con cifratura AES-GCM e derivazione della chiave dal PIN;
- quarantena degli eventi offline in attesa di riconciliazione;
- log e audit per operazioni specifiche.

### 7.1 Limiti della sicurezza tecnica

Nessuna singola misura garantisce da sola la sicurezza dell'intero servizio. Prima dell'adozione reale occorre verificare:

1. configurazione effettiva di tutte le policy RLS;
2. isolamento tra due scuole e tra utenti con ruoli differenti;
3. gestione delle sessioni, revoca degli accessi e recupero degli account;
4. protezione dei dispositivi condivisi;
5. conservazione, accesso e cancellazione dei dati;
6. gestione degli incidenti e dei backup;
7. configurazione dei servizi esterni e dei relativi segreti.

### 7.2 Privacy e contesto scolastico

La presenza di una pagina privacy nel repository non equivale a una verifica legale della piattaforma.

Prima di raccogliere dati di studenti e personale, la scuola e il soggetto che gestisce il bar devono definire almeno:

- titolare e responsabili del trattamento;
- finalità e basi giuridiche;
- categorie di dati trattati;
- tempi di conservazione;
- informative per utenti e famiglie, quando necessarie;
- gestione dei diritti degli interessati;
- accordi con i fornitori tecnologici;
- procedure per violazioni dei dati;
- valutazione dell'eventuale necessità di una DPIA.

Questi aspetti richiedono una valutazione concreta da parte dei soggetti responsabili e, quando necessario, del DPO e di un consulente competente. Non possono essere considerati risolti dal solo codice.

---

## 8. Test e qualità del software

Il repository contiene test e workflow di automazione che coprono più livelli.

| Livello | Verifiche previste |
| --- | --- |
| Sintassi | Controlli automatici sui moduli JavaScript |
| Unit test | Test delle funzioni applicative con Node.js |
| Build | Compilazione Vite |
| Database | Test SQL su PostgreSQL 17 |
| Autorizzazioni | Verifica dei ruoli e delle policy |
| Concorrenza | Controlli su disponibilità e ultima unità di magazzino |
| Riconciliazione | Test su pagamenti, rimborsi e operazioni offline |
| Browser | Workflow Playwright su Chromium, Firefox e WebKit |
| Backup | Test dedicati al ripristino di backup cifrati |

Per eseguire le verifiche locali:

```bash
npm ci
npm run verify
```

Il comando `verify` esegue il controllo di sintassi, i test unitari e la build. I workflow GitHub Actions aggiungono verifiche specifiche per database e browser.

**Cosa non dimostrano i test automatici:** non certificano la correttezza dell'intero servizio in condizioni reali, la qualità della rete della scuola, l'usabilità durante un intervallo affollato, la corretta configurazione dei servizi esterni o l'adeguatezza amministrativa e legale.

---

## 9. Vantaggi

### Per gli studenti e gli utenti

- Possibilità di consultare il menu prima dell'intervallo.
- Ordini organizzati per fascia di ritiro.
- Informazioni su ingredienti e allergeni.
- Storico degli ordini e possibilità di riordinare.
- Accesso da smartphone, tablet o computer.
- Possibilità di partecipare a ordini di gruppo.

### Per il personale del bar

- Una coda di lavoro centralizzata.
- Maggiore visibilità sugli ordini in arrivo.
- Strumenti per gestire modifiche e sostituzioni.
- Controllo delle disponibilità.
- Distinzione tra attività di banco, cassa e magazzino.
- Tracciabilità delle operazioni e delle eccezioni.

### Per la scuola e la gestione amministrativa

- Maggiore organizzazione del servizio.
- Report ed esportazione dei dati.
- Gestione centralizzata del bar.
- Separazione dei ruoli.
- Possibilità architetturale di estendere il sistema ad altri istituti.
- Maggiore trasparenza sui flussi operativi.

### Vantaggi tecnici

- Non richiede l'installazione di un'app nativa dagli store.
- Frontend statico e servizi backend gestiti.
- Architettura modulare.
- Test automatizzati e workflow CI.
- Integrazione con servizi diffusi.
- Possibilità di distribuire aggiornamenti senza aggiornare manualmente ogni dispositivo.

---

## 10. Limiti e criticità attuali

Una valutazione seria deve distinguere ciò che è già presente da ciò che deve ancora essere validato.

### 10.1 Pagamenti non pronti per l'esercizio reale

Il merchant scolastico è stato collegato in modalità di test, ma il flusso completo di pagamento, webhook, riconciliazione e rimborso deve terminare il collaudo. I pagamenti live sono disabilitati.

### 10.2 Offline non completo

Il terminale offline dispone di una base di sicurezza e di una coda cifrata, ma non equivale a un sistema di vendita completamente autonomo senza rete.

In particolare:

- gli eventi offline vengono messi in quarantena;
- non devono essere considerati automaticamente vendite definitive;
- la riapertura completa della PWA senza connettività non è supportata in tutti i passaggi;
- la perdita o la cancellazione dei dati locali può compromettere il recupero delle operazioni non sincronizzate;
- il comportamento su tablet fisici deve essere provato nel contesto reale.

### 10.3 Notifiche push da validare

La struttura per Web Push è presente, ma la consegna a browser chiuso richiede chiavi VAPID e un invocatore schedulato configurati correttamente. Le notifiche devono essere provate su dispositivi reali, inclusi iOS e Android.

### 10.4 Dipendenza dalla connettività

Ordini, autenticazione, disponibilità e sincronizzazione dipendono in larga parte dai servizi online. Un'interruzione di rete o del backend può compromettere il servizio. La scuola deve quindi predisporre una procedura alternativa per continuare a lavorare.

### 10.5 Infrastruttura e backup

Il repository contiene indicazioni specifiche sulla gestione dei backup. I workflow di backup automatico si rifiutano di funzionare quando il repository è pubblico, per evitare di pubblicare artifact contenenti dati sensibili. Occorre verificare che backup cifrati e copie di sicurezza siano conservati in un ambiente privato e che il ripristino sia effettivamente provato.

### 10.6 Verifiche operative ancora necessarie

Non sono sostituibili dai test automatici:

- prove di carico durante un intervallo reale;
- verifica dei tempi di preparazione e ritiro;
- prove con dispositivi e reti della scuola;
- formazione del personale;
- procedure per errori, rimborsi e contestazioni;
- verifica di accessibilità con utenti reali;
- verifica legale, fiscale e privacy.

### 10.7 Dipendenza da fornitori esterni

Supabase, GitHub Pages, Stripe e i servizi di invio email/notifiche hanno disponibilità, limiti, condizioni e costi propri. Il funzionamento complessivo dipende dalla loro configurazione e continuità.

---

## 11. Cosa serve prima di adottarla in una scuola

Questa è la parte più importante per passare da un progetto software a un servizio utilizzabile ogni giorno.

### 11.1 Completare il collaudo dei pagamenti

- Completare il checkout in ambiente Stripe sandbox.
- Verificare webhook firmati e idempotenza degli eventi.
- Provare pagamenti riusciti, annullati, rifiutati e in ritardo.
- Verificare rimborsi totali e ripartiti tra più pagatori.
- Verificare la riconciliazione tra pagamenti online, contanti e POS esterno.
- Definire chi è il soggetto venditore e chi è responsabile degli incassi.
- Abilitare l'ambiente live soltanto dopo le verifiche e gli adempimenti richiesti da Stripe.

### 11.2 Completare il collaudo dell'infrastruttura

- Verificare il progetto Supabase effettivamente utilizzato.
- Verificare tutte le migrazioni e la cronologia del database.
- Configurare e verificare le funzioni Edge necessarie.
- Configurare email transazionali e recupero account.
- Configurare VAPID e scheduler per le push.
- Predisporre monitoraggio, alert e gestione degli errori.
- Conservare backup cifrati in una destinazione privata.
- Eseguire una prova documentata di ripristino.
- Definire una procedura di aggiornamento e rollback.

### 11.3 Verificare sicurezza e privacy

- Audit delle policy RLS e delle funzioni privilegiate.
- Test di isolamento tra scuole, utenti e ruoli.
- Revisione delle autorizzazioni del personale.
- Revisione dei flussi di autenticazione e recupero.
- Verifica della protezione dei tablet condivisi.
- Definizione delle informative e degli accordi sul trattamento.
- Definizione di tempi di conservazione e cancellazione.
- Procedura per incidenti e violazioni dei dati.
- Revisione indipendente della sicurezza prima di un utilizzo esteso.

### 11.4 Verificare gli aspetti amministrativi e fiscali

La scuola deve chiarire il modello di gestione del bar: chi vende, chi incassa, chi emette i documenti fiscali, chi gestisce i rimborsi e chi risponde del servizio.

BreakApp non sostituisce un registratore telematico, un sistema fiscale o la contabilità ufficiale. L'integrazione con questi strumenti, se necessaria, deve essere progettata e verificata separatamente.

### 11.5 Eseguire un progetto pilota reale

Prima di coinvolgere un intero istituto, è opportuno procedere per fasi:

1. ambiente di test con prodotti e utenti fittizi;
2. simulazione completa di una giornata di servizio;
3. prova con un gruppo ristretto di utenti e personale;
4. prova in un intervallo reale, con procedura alternativa pronta;
5. raccolta dei problemi e correzione;
6. estensione graduale solo dopo l'approvazione dei responsabili.

### 11.6 Preparare il personale e gli utenti

Servono procedure semplici e documentate per:

- apertura e chiusura del servizio;
- gestione degli ordini;
- uso della cassa;
- consegna e verifica dei ritiri;
- indisponibilità dei prodotti;
- rimborsi;
- errori di rete;
- uso dei dispositivi condivisi;
- assistenza agli utenti.

### 11.7 Stabilire un piano di continuità

La scuola deve poter continuare a gestire il bar anche se BreakApp o la connessione non sono disponibili. Occorre definire in anticipo come raccogliere gli ordini, come registrare gli incassi e come riconciliare le operazioni dopo il ripristino.

---

## 12. Roadmap consigliata

La seguente roadmap è una proposta di priorità per arrivare a un'adozione scolastica affidabile. Non rappresenta una dichiarazione che tutte queste attività siano già pianificate o completate.

| Priorità | Attività | Risultato atteso |
| --- | --- | --- |
| P0 | Collaudo completo Stripe sandbox | Pagamenti e rimborsi verificati |
| P0 | Audit RLS, ruoli e funzioni server-side | Isolamento e autorizzazioni validate |
| P0 | Backup privati e restore documentato | Recuperabilità dei dati |
| P0 | Verifica privacy, responsabilità e fiscalità | Modello operativo approvato |
| P1 | Test su tablet e telefoni fisici | Compatibilità e usabilità validate |
| P1 | Configurazione SMTP e notifiche push | Comunicazioni affidabili |
| P1 | Procedure di cassa e continuità | Gestione delle anomalie |
| P1 | Pilota controllato nel bar scolastico | Validazione sul campo |
| P2 | Miglioramento accessibilità e documentazione utenti | Adozione più semplice |
| P2 | Monitoraggio e supporto operativo | Manutenzione sostenibile |
| P2 | Estensione a più scuole | Adozione multistituto verificata |

### Criteri minimi per dichiarare BreakApp pronta

La piattaforma dovrebbe essere considerata pronta per un utilizzo operativo solo quando:

- tutti i test automatici sono superati;
- i flussi critici sono stati verificati su ambiente reale controllato;
- pagamenti e rimborsi sono stati collaudati e autorizzati;
- backup e ripristino sono stati provati;
- sicurezza e privacy sono state valutate;
- il personale è stato formato;
- esiste una procedura alternativa in caso di indisponibilità;
- il responsabile del servizio ha approvato l'avvio.

---

## 13. Installazione e sviluppo

### Requisiti

- Node.js **22.12.0 o superiore**.
- npm.
- Un progetto Supabase dedicato a BreakApp.
- Le credenziali pubbliche del progetto Supabase per lo sviluppo frontend.

### Clonare il repository

```bash
git clone https://github.com/ambrogiocorti/BreakApp.git
cd BreakApp
```

### Installare le dipendenze

```bash
npm ci
```

### Configurare le variabili locali

Crea un file `.env.local` nella radice del progetto:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
```

Le variabili `VITE_*` sono incorporate nel codice client e devono contenere esclusivamente valori pubblicabili. **Non inserire mai** service role key, chiavi segrete Stripe, password del database o segreti OAuth nel frontend o nel repository.

Il file `.env.example` contiene i nomi delle variabili richieste.

### Avviare il server di sviluppo

```bash
npm run dev
```

Apri nel browser l'indirizzo locale mostrato da Vite, normalmente:

```text
http://127.0.0.1:5173/
```

### Eseguire i controlli

```bash
npm run check
npm test
npm run build
npm run verify
```

Per visualizzare la build:

```bash
npm run preview
```

### Script disponibili

| Comando | Descrizione |
| --- | --- |
| `npm run dev` | Avvia il server Vite locale |
| `npm run check` | Controlla la sintassi |
| `npm test` | Esegue i test unitari |
| `npm run build` | Crea la build di produzione |
| `npm run preview` | Serve localmente la build |
| `npm run verify` | Esegue controlli, test e build |

---

## 14. Configurazione e pubblicazione

### Ambiente attualmente pubblicato

La versione pilota è raggiungibile da:

**https://ambrogiocorti.github.io/BreakApp/**

Il frontend è pubblicato tramite GitHub Pages. Il database e i servizi backend non sono ospitati da GitHub Pages: sono gestiti separatamente tramite Supabase e i servizi integrati.

### Configurazione Supabase

Il frontend richiede:

- URL del progetto Supabase;
- Publishable Key.

Le funzioni server-side possono richiedere ulteriori segreti, che devono essere configurati nel pannello sicuro di Supabase e mai inseriti nel codice pubblico.

### Database e migrazioni

Il repository contiene una baseline SQL storica in `supabase/sql/` e migrazioni successive in `supabase/migrations/`.

L'ordine di applicazione è importante. Non eseguire indiscriminatamente tutti gli script su un database già esistente e non utilizzare `supabase db push` su un database vuoto senza prima ricostruire e riconciliare la cronologia della baseline. Seguire la documentazione dedicata alle migrazioni.

### Funzioni Edge

Il repository include funzioni serverless per accesso ospite, registrazione amministrativa, notifiche push, checkout Stripe, onboarding Connect e rimborsi. Devono essere distribuite e configurate sul progetto Supabase corretto, con i segreti richiesti e le impostazioni di verifica previste per ciascun endpoint.

### Attenzione ai segreti e ai backup

Il repository è pubblico. Non inserire mai dati personali, credenziali o dump non cifrati nei commit o negli artifact pubblicamente accessibili. La documentazione sui backup segnala che i workflow automatici sono intenzionalmente bloccati quando il repository è pubblico: i backup devono essere conservati in una destinazione privata e protetta.

---

## 15. Struttura del repository

La struttura principale del progetto è organizzata in questo modo:

```text
BreakApp/
├── .github/
│   └── workflows/       # CI, test, deploy e attività automatizzate
├── docs/                # Documentazione tecnica e runbook
├── public/              # Asset PWA, manifest, service worker e pagine legali
├── scripts/             # Script di verifica e supporto
├── src/
│   ├── css/             # Stili
│   └── js/
│       ├── core/        # Moduli fondamentali
│       └── features/    # Funzionalità applicative
├── supabase/
│   ├── functions/       # Edge Functions
│   ├── migrations/      # Migrazioni incrementali
│   ├── ops/             # Operazioni e procedure
│   └── sql/             # Baseline e script SQL storici
├── tests/
│   ├── db/              # Test database
│   ├── e2e/             # Test end-to-end
│   ├── scripts/         # Supporto ai test
│   └── unit/            # Test unitari
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

---

## 16. Documentazione tecnica

Per approfondire configurazione e funzionamento sono disponibili documenti specifici:

| Documento | Contenuto |
| --- | --- |
| [Flussi completi](docs/COMPLETE_WORKFLOWS.md) | Regole operative e casi d'uso |
| [Configurazione Auth](docs/AUTH_PROVIDER_SETUP.md) | Provider Google/Microsoft e autenticazione |
| [Configurazione Supabase](docs/SUPABASE_SETUP_ONLINE.md) | Creazione e collegamento del progetto |
| [Migrazioni Supabase](docs/SUPABASE_MIGRATIONS.md) | Ordine e gestione degli aggiornamenti database |
| [Sicurezza offline](docs/OFFLINE_STAGING_SECURITY.md) | Cifratura, coda offline e quarantena |
| [Sicurezza backup](docs/SICUREZZA_BACKUP.md) | Protezione e destinazione dei backup |
| [Attivazione Web Push](docs/WEB_PUSH_VAPID_ACTIVATION.md) | Configurazione delle notifiche push |
| [Attivazione Stripe di test](docs/STRIPE_TEST_MERCHANT_ACTIVATION.md) | Configurazione del merchant sandbox |
| [Deployment GitHub Pages](docs/GITHUB_PAGES_DEPLOYMENT.md) | Pubblicazione del frontend |
| [Workflow del database](.github/workflows/database.yml) | Verifiche automatiche del database |
| [Workflow browser](.github/workflows/multibrowser.yml) | Test multi-browser |

---

## 17. Licenza e responsabilità

Il repository contiene un file [LICENSE](LICENSE): fare riferimento al testo della licenza per conoscere le condizioni di utilizzo, modifica e distribuzione del software.

BreakApp è fornita nello stato in cui si trova. La disponibilità del codice e la presenza di test non costituiscono garanzia di assenza di errori, conformità normativa o idoneità automatica all'utilizzo in un istituto scolastico.

Prima di un utilizzo con utenti reali, la scuola e il gestore del bar devono verificare responsabilità, privacy, sicurezza, pagamenti, fiscalità, continuità operativa e procedure interne.

---

<p align="center">
  <strong>BreakApp — Un servizio bar scolastico più organizzato, accessibile e tracciabile.</strong>
  <br>
  <sub>Progetto in evoluzione · Ambiente pilota · Dicembre 2026</sub>
</p>
