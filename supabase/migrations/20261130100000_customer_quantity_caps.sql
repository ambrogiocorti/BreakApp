-- Sicurezza (test del 30/11/2026): uno studente o un ospite poteva prenotare
-- fino a 1000 pezzi per prodotto e 100 righe in un solo ordine, anche senza
-- essere a scuola quando la scuola non richiede la posizione. Bastava per
-- riempire il banco di ordini scherzo o esaurire le scorte del giorno.
--
-- Limiti per chi ordina per sé (cliente = utente collegato):
--   * al massimo 20 pezzi dello stesso prodotto;
--   * al massimo 30 pezzi in tutto per ordine o per carrello personale di gruppo.
-- Le operazioni del personale (cambi, modifiche approvate, vendite al banco)
-- non passano da qui perché l'utente collegato non è il cliente.

create or replace function app_private.enforce_customer_quantity_caps()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_others integer;
begin
  if v_actor is null or new.removed_at is not null then
    return new;
  end if;
  if tg_table_name = 'order_items' then
    select customer_id into v_owner from public.orders where id = new.order_id;
    if v_owner is distinct from v_actor then
      return new;
    end if;
    select coalesce(sum(quantity), 0) into v_others
      from public.order_items
     where order_id = new.order_id and id <> new.id and removed_at is null;
  else
    if new.user_id is distinct from v_actor then
      return new;
    end if;
    select coalesce(sum(quantity), 0) into v_others
      from public.group_cart_items
     where group_id = new.group_id and user_id = new.user_id
       and id <> new.id and removed_at is null;
  end if;
  if new.quantity > 20 then
    raise exception 'Puoi prenotare al massimo 20 pezzi dello stesso prodotto.'
      using errcode = 'P0001';
  end if;
  if v_others + new.quantity > 30 then
    raise exception 'Puoi prenotare al massimo 30 pezzi per ordine.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function app_private.enforce_customer_quantity_caps() from public, anon, authenticated;

drop trigger if exists breakapp_customer_quantity_caps on public.order_items;
create trigger breakapp_customer_quantity_caps
  before insert or update of quantity, removed_at on public.order_items
  for each row execute function app_private.enforce_customer_quantity_caps();

drop trigger if exists breakapp_customer_quantity_caps on public.group_cart_items;
create trigger breakapp_customer_quantity_caps
  before insert or update of quantity, removed_at on public.group_cart_items
  for each row execute function app_private.enforce_customer_quantity_caps();

-- Difesa in profondità: le due funzioni della registrazione Admin controllano
-- già il ruolo service_role al loro interno, ma erano eseguibili da chiunque
-- (anon e authenticated). Ora le può chiamare solo il backend.
do $$
begin
  if to_regprocedure('public.admin_registration_invite_valid(text,text)') is not null then
    revoke all on function public.admin_registration_invite_valid(text, text) from public, anon, authenticated;
    grant execute on function public.admin_registration_invite_valid(text, text) to service_role;
  end if;
  if to_regprocedure('public.consume_admin_registration_invite(text,text)') is not null then
    revoke all on function public.consume_admin_registration_invite(text, text) from public, anon, authenticated;
    grant execute on function public.consume_admin_registration_invite(text, text) to service_role;
  end if;
end $$;
