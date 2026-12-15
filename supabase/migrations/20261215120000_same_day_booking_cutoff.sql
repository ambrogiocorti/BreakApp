-- Regola per scuola (15/12/2026): "prenotazioni per oggi solo fino alle …".
-- Richiesta dopo l'incontro con il preside dell'ITSOS: gli studenti prenotano
-- prima della prima ora, così il bar prepara tutto in anticipo.
-- Ogni scuola la sceglie da sola: NULL = nessun limite (comportamento di prima,
-- si prenota fino all'inizio della fascia). Le altre scuole non cambiano.
--
-- Vale solo per chi prenota per sé (cliente o coordinatore del gruppo):
-- spostamenti automatici, approvazioni e operazioni del personale non sono
-- toccati. Le prenotazioni per i giorni successivi restano sempre possibili.

alter table public.schools
  add column if not exists same_day_booking_until time without time zone;

create or replace function app_private.enforce_same_day_booking_cutoff()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_until time without time zone;
  v_tz text;
  v_date date;
begin
  if v_actor is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.pickup_window_id is not distinct from old.pickup_window_id then
    return new;
  end if;
  v_owner := (case tg_table_name
    when 'orders' then to_jsonb(new)->>'customer_id'
    else to_jsonb(new)->>'coordinator_id'
  end)::uuid;
  if v_owner is distinct from v_actor then
    return new;
  end if;
  select s.same_day_booking_until, s.timezone, w.service_date
    into v_until, v_tz, v_date
    from public.pickup_windows w
    join public.schools s on s.id = w.school_id
   where w.id = new.pickup_window_id;
  if v_until is null then
    return new;
  end if;
  if v_date = (now() at time zone v_tz)::date
     and (now() at time zone v_tz)::time >= v_until then
    raise exception 'Le prenotazioni per oggi si chiudono alle %. Puoi prenotare per i prossimi giorni.',
      to_char(v_until, 'FMHH24:MI')
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function app_private.enforce_same_day_booking_cutoff() from public, anon, authenticated;

drop trigger if exists breakapp_same_day_booking_cutoff on public.orders;
create trigger breakapp_same_day_booking_cutoff
  before insert or update of pickup_window_id on public.orders
  for each row execute function app_private.enforce_same_day_booking_cutoff();

drop trigger if exists breakapp_same_day_booking_cutoff on public.group_drafts;
create trigger breakapp_same_day_booking_cutoff
  before insert or update of pickup_window_id on public.group_drafts
  for each row execute function app_private.enforce_same_day_booking_cutoff();

drop trigger if exists breakapp_same_day_booking_cutoff on public.group_orders;
create trigger breakapp_same_day_booking_cutoff
  before insert or update of pickup_window_id on public.group_orders
  for each row execute function app_private.enforce_same_day_booking_cutoff();

-- L'Admin della scuola (con 2FA) sceglie l'orario, o lo toglie con NULL.
create or replace function public.set_school_same_day_booking_until(p_school uuid, p_until time without time zone)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if auth.uid() is null or (auth.jwt()->>'aal') <> 'aal2' then
    raise exception 'È richiesta autenticazione Admin con 2FA';
  end if;
  if not exists(select 1 from public.school_memberships m
    join public.role_assignments r on r.membership_id = m.id
    where m.school_id = p_school and m.user_id = auth.uid()
      and m.membership_status = 'active' and r.role_code = 'school_admin') then
    raise exception 'Non sei Admin della scuola selezionata';
  end if;
  update public.schools set same_day_booking_until = p_until where id = p_school;
  if not found then
    raise exception 'Scuola non disponibile';
  end if;
end;
$$;

revoke all on function public.set_school_same_day_booking_until(uuid, time without time zone) from public, anon, authenticated;
grant execute on function public.set_school_same_day_booking_until(uuid, time without time zone) to authenticated;
