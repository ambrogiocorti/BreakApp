/** Configurazione pubblica: non contiene né sostituisce autorizzazioni server. */
export function readSupabaseConfig(env) {
  const urlText = String(env?.VITE_SUPABASE_URL ?? '').trim();
  const key = String(env?.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  if (!urlText || !key || urlText.includes('your-project') || key.endsWith('_example')) {
    return { configured: false, reason: 'Configura il progetto Supabase di sviluppo nel file .env.' };
  }
  if (!key.startsWith('sb_publishable_')) {
    return { configured: false, reason: 'Usa soltanto la chiave pubblicabile Supabase (sb_publishable_…).' };
  }
  try {
    const url = new URL(urlText);
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
      return { configured: false, reason: 'L’URL Supabase deve utilizzare HTTPS.' };
    }
    if (url.username || url.password || url.search || url.hash) {
      return { configured: false, reason: 'L’URL Supabase contiene parametri non consentiti.' };
    }
    return { configured: true, url: url.origin, publishableKey: key };
  } catch {
    return { configured: false, reason: 'URL Supabase non valido.' };
  }
}

/**
 * Configurazione dell'installazione (pubblica, decisa a build time).
 * Senza variabili: piattaforma per più scuole, con tutti gli accessi.
 * VITE_SCHOOL_ID      versione per una sola scuola (es. quella dell'ITSOS)
 * VITE_SCHOOL_NAME    nome mostrato nella pagina di accesso
 * VITE_AUTH_PROVIDERS accessi esterni mostrati: "google,microsoft" (predefinito), "microsoft", ""
 * VITE_ONLINE_PAYMENTS "off" nasconde il pagamento online: si paga solo al banco
 * VITE_TEST_ONLY_REDIRECT percorso (es. /BreakApp/itsos/) dove mandare chi non è Super Admin
 * Non è un controllo di sicurezza: scuola e ruolo restano verificati sul server.
 */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function readDeploymentConfig(env){
  const schoolId=String(env?.VITE_SCHOOL_ID??'').trim();
  const schoolName=String(env?.VITE_SCHOOL_NAME??'').trim().slice(0,80);
  const rawProviders=env?.VITE_AUTH_PROVIDERS;
  const names=rawProviders==null?['google','microsoft']
    :String(rawProviders).split(',').map(p=>p.trim().toLowerCase()).filter(Boolean);
  return {
    schoolId:UUID.test(schoolId)?schoolId.toLowerCase():null,
    schoolName:schoolName||null,
    providers:{google:names.includes('google'),azure:names.includes('microsoft')},
    onlinePayments:String(env?.VITE_ONLINE_PAYMENTS??'').trim().toLowerCase()!=='off',
    testOnlyRedirect:/^\/(?:[a-zA-Z0-9._~-]+\/)*$/.test(String(env?.VITE_TEST_ONLY_REDIRECT??''))?String(env.VITE_TEST_ONLY_REDIRECT):null
  };
}
