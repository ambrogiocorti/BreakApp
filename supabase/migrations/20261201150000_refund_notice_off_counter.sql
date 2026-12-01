-- 2026-12-01: rimborso di un ordine concluso fatto lontano dal banco (es. da
-- Admin scuola, senza cassa aperta) non mandava nessun avviso: il messaggio
-- «Rimborso richiesto: …» è tra quelli di routine (decisione 14/11, pensata
-- per il rimborso fatto al banco davanti allo studente).
-- Ora: chi rimborsa con la propria cassa aperta in quel bar è al banco → nessun
-- avviso (come prima). Altrimenti lo studente riceve un avviso chiaro: contanti
-- da ritirare al banco e/o importo che torna sulla carta.
create or replace function public.request_completed_order_refund(p_kind text, p_order uuid, p_key uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  j jsonb;
  v_paid bigint;
  outcome jsonb;
  v_cash bigint;
  v_online bigint;
  v_at_counter boolean;
  v_message text;
begin
  j := app_private.order_scope(p_kind, p_order, 'internal');
  if not (
    app_private.can_manage_support_school((j->>'school_id')::uuid)
    or (p_kind = 'individual' and app_private.can_serve_group_bar((j->>'school_id')::uuid))
  ) or p_key is null or length(btrim(coalesce(p_reason, ''))) not between 8 and 300 then
    raise exception 'Solo Admin scuola con 2FA o Barista della scuola possono rimborsare ordini individuali, indicando un motivo valido';
  end if;
  if j->>'status' not in ('delivered', 'no_show') then
    raise exception 'Il rimborso amministrativo richiede un ordine concluso';
  end if;
  perform app_private.assert_no_pending_checkout(p_kind, p_order);
  v_paid := app_private.order_paid_cents(p_kind, p_order);
  perform app_private.refund_order_credit(p_kind, p_order, null, v_paid, p_key, p_reason);
  select coalesce(jsonb_agg(jsonb_build_object(
    'refund_id', r.id,
    'account', a.stripe_account_id,
    'payment_intent', a.stripe_payment_intent_id,
    'amount_cents', r.amount_cents,
    'status', r.status
  )), '[]'::jsonb), coalesce(sum(r.amount_cents),0)
  into outcome, v_online
  from public.payment_refunds r
  join public.payment_attempts a on a.id = r.payment_id
  where r.request_key = p_key;
  select coalesce(sum(amount_cents),0) into v_cash from public.cash_refund_obligations where request_key = p_key;
  if outcome = '[]'::jsonb and v_cash = 0 then
    raise exception 'Nessun importo residuo da rimborsare';
  end if;
  v_at_counter := exists(select 1 from public.cash_sessions s
    where s.actor_id = auth.uid() and s.closed_at is null
      and s.school_id = (j->>'school_id')::uuid
      and (j->>'bar_id' is null or s.bar_id = (j->>'bar_id')::uuid));
  if v_at_counter then
    -- Al banco, davanti allo studente: nessun avviso (filtrato come routine).
    perform app_private.notify_order_change(p_kind, p_order,
      'Rimborso richiesto: importi online in elaborazione ai pagatori originali; eventuali contanti devono essere restituiti fisicamente.');
  else
    -- Prima l'azione (resta sullo schermo bloccato), poi l'importo (solo in app).
    v_message := case
      when v_cash > 0 and v_online > 0 then 'Il bar ti ha rimborsato un ordine già ritirato: passa al banco a ritirare i contanti, la parte pagata online torna sulla carta in pochi giorni.'
      when v_cash > 0 then 'Il bar ti ha rimborsato un ordine già ritirato: passa al banco a ritirare i contanti.'
      else 'Il bar ti ha rimborsato un ordine già ritirato: l’importo torna sulla carta usata, di solito in pochi giorni.' end;
    v_message := v_message || ' Importo: € ' || replace(to_char((v_cash + v_online) / 100.0, 'FM999990.00'), '.', ',') || '.';
    perform app_private.notify_order_change(p_kind, p_order, v_message);
  end if;
  return jsonb_build_object('online', outcome, 'cash_pending', v_cash);
end;
$function$;
