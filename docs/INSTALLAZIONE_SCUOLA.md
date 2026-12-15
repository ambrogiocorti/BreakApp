# Versione per una sola scuola

BreakApp resta una piattaforma per più scuole. Lo stesso codice si può però
pubblicare in una **versione per una sola scuola**, per esempio sul dominio
dell'istituto. Non serve un'altra copia del codice: cambiano solo alcune
variabili pubbliche al momento della build.

| Variabile | Esempio (ITSOS) | Effetto |
| --- | --- | --- |
| `VITE_SCHOOL_ID` | `92e1b26a-a495-4e29-b898-69b3432bd993` | L'accesso ospite propone solo questa scuola |
| `VITE_SCHOOL_NAME` | `ITSOS Marie Curie` | Nome nella pagina di accesso |
| `VITE_AUTH_PROVIDERS` | `microsoft` | Accessi esterni mostrati: `google,microsoft` (predefinito), `microsoft`, `google` o vuoto |
| `VITE_ONLINE_PAYMENTS` | `off` | Niente «Paga online»: si paga solo al banco |
| `GITHUB_PAGES_BASE` | `/` su un dominio proprio | Percorso pubblico dell'app |
| `BREAKAPP_PWA_NAME` | `BreakApp ITSOS` | Nome dell'app installata sul telefono |

Senza queste variabili la build è identica alla piattaforma generale: tutte le
scuole, Google, Microsoft, ospiti, registrazioni e area Admin.

Queste variabili non sono controlli di sicurezza. Scuola, ruolo e permessi di
ogni account restano verificati dal database, come nella versione generale.

## Oggi su GitHub Pages

- `https://ambrogiocorti.github.io/BreakApp/` → versione generale, solo per le prove del
  Super Admin (`VITE_TEST_ONLY=on`): chiunque altro vede una pagina bloccata, senza
  rimandi a nessuna scuola. Per accedere come Super Admin aprire `https://ambrogiocorti.github.io/BreakApp/?prova`
  (esattamente `?prova`: il permesso non viene ricordato, ogni altro indirizzo resta bloccato).
  Non è un controllo di sicurezza: i dati restano protetti dal database.
- `https://ambrogiocorti.github.io/BreakApp/itsos/` → versione ITSOS:
  email e password, Microsoft, ospiti. Niente Google e niente pagamento online.

Il workflow `github-pages.yml` costruisce entrambe.

## Sul dominio della scuola

1. Build con le variabili sopra e `GITHUB_PAGES_BASE=/`, poi
   `node scripts/prepare-github-pages.mjs`; si pubblica la cartella `dist`.
2. In Supabase → Authentication → URL Configuration aggiungere l'indirizzo
   esatto del sito tra i Redirect URLs (serve per Microsoft e per le email).
3. Aggiungere lo stesso indirizzo al secret `BREAKAPP_ALLOWED_SITE_URLS` delle
   funzioni (vedi `HOSTING_ALLOWED_SITES.md`), elencando anche quelli già attivi.
4. Nel portale Microsoft (Azure) non serve cambiare nulla: il ritorno passa
   sempre da Supabase.

Il database può restare quello attuale o essere un progetto Supabase della
scuola: in quel caso cambiano anche `VITE_SUPABASE_URL` e
`VITE_SUPABASE_PUBLISHABLE_KEY` e vanno applicate tutte le migrazioni.
