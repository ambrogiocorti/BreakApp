CREATE OR REPLACE FUNCTION public.confirm_cash_refund_return(p_refund uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  r public.cash_refund_obligations%rowtype;
  j jsonb;
  v_session uuid;
  v_admin boolean;
  v_bar uuid;
BEGIN
  SELECT * INTO r
  FROM public.cash_refund_obligations
  WHERE id = p_refund
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Restituzione non disponibile';
  END IF;

  v_admin := app_private.can_manage_support_school(r.school_id);
  IF NOT v_admin
     AND NOT app_private.can_serve_group_bar(r.school_id) THEN
    RAISE EXCEPTION 'Solo Admin scuola con 2FA o Barista della scuola possono registrare la restituzione';
  END IF;

  IF length(btrim(coalesce(p_reason, ''))) < 8 THEN
    RAISE EXCEPTION 'Motivazione richiesta (almeno 8 caratteri)';
  END IF;

  IF r.status = 'returned' THEN
    RETURN;
  END IF;
  IF r.status <> 'pending' THEN
    RAISE EXCEPTION 'Restituzione non più disponibile';
  END IF;

  j := app_private.order_scope(
    CASE WHEN r.order_id IS NULL THEN 'group' ELSE 'individual' END,
    coalesce(r.order_id, r.group_order_id),
    'internal'
  );
  v_bar := (j->>'bar_id')::uuid;

  IF NOT v_admin THEN
    SELECT id INTO v_session
    FROM public.cash_sessions
    WHERE bar_id = v_bar
      AND actor_id = auth.uid()
      AND closed_at IS NULL
    FOR UPDATE;

    IF v_session IS NULL THEN
      RAISE EXCEPTION 'Apri il turno di cassa per registrare la restituzione fisica';
    END IF;
  END IF;

  -- Admin: movimento finanziario fuori turno, senza alterare una chiusura
  -- immutabile o il saldo della sessione di un altro operatore.
  -- Barista: resta obbligatorio il proprio turno aperto.
  INSERT INTO public.cash_entries(
    session_id, school_id, bar_id, actor_id, kind,
    amount_cents, source_key, reason
  )
  VALUES (
    v_session, r.school_id, v_bar, auth.uid(), 'withdrawal',
    -r.amount_cents, 'cash_refund:' || r.id, left(btrim(p_reason), 500)
  )
  ON CONFLICT (source_key) DO NOTHING;

  UPDATE public.cash_refund_obligations
  SET status = 'returned', returned_by = auth.uid(), returned_at = now()
  WHERE id = r.id;

  IF r.order_id IS NOT NULL THEN
    PERFORM app_private.refresh_individual_balance(r.order_id);
  END IF;
END;
$function$;
