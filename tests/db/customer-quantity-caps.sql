-- Limiti anti ordine-scherzo per chi ordina per se' (20261130100000). Database CI usa e getta.
\set ON_ERROR_STOP on
begin;
reset role;
insert into auth.users(id,email,email_confirmed_at) values
 ('96111111-1111-4111-8111-111111111111','limiti-cliente@test.invalid',now()),
 ('96333333-3333-4333-8333-333333333333','limiti-barista@test.invalid',now());
insert into public.schools(id,slug,name,latitude,longitude,max_unpaid_orders_per_customer)
 values('96000000-0000-4000-8000-000000000001','limiti-school','Scuola limiti',45,9,10);
insert into public.bars(id,school_id,name) values('96000000-0000-4000-8000-000000000002','96000000-0000-4000-8000-000000000001','Bar limiti');
insert into public.categories(id,school_id,bar_id,name) values('96000000-0000-4000-8000-000000000003','96000000-0000-4000-8000-000000000001','96000000-0000-4000-8000-000000000002','Cibo');
insert into public.products(id,school_id,bar_id,category_id,name,price_cents) values
 ('96000000-0000-4000-8000-000000000004','96000000-0000-4000-8000-000000000001','96000000-0000-4000-8000-000000000002','96000000-0000-4000-8000-000000000003','Panino',250),
 ('96000000-0000-4000-8000-000000000005','96000000-0000-4000-8000-000000000001','96000000-0000-4000-8000-000000000002','96000000-0000-4000-8000-000000000003','Acqua',100);
insert into public.daily_stock(school_id,bar_id,product_id,service_date,capacity)
 select p.school_id,p.bar_id,p.id,(now() at time zone 'Europe/Rome')::date+d,5000
 from public.products p cross join generate_series(0,1) d where p.bar_id='96000000-0000-4000-8000-000000000002';
insert into public.bar_opening_hours(school_id,bar_id,weekday,starts_at,ends_at)
 select '96000000-0000-4000-8000-000000000001','96000000-0000-4000-8000-000000000002',d,'00:00','23:59' from generate_series(0,6) d;
insert into public.pickup_windows(id,school_id,bar_id,service_date,starts_at,ends_at) values
 ('96000000-0000-4000-8000-000000000009','96000000-0000-4000-8000-000000000001','96000000-0000-4000-8000-000000000002',(now() at time zone 'Europe/Rome')::date+1,'12:00','12:15');
create function pg_temp.actor(p_user uuid) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub',p_user::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','aal','aal1','is_anonymous',false)::text,true);
end;$$;
create function pg_temp.order_sql(p_items text) returns text language sql as $q$
 select format($f$select public.submit_individual_order('96000000-0000-4000-8000-000000000002','96000000-0000-4000-8000-000000000009',%L::jsonb,gen_random_uuid(),45,9,10,now())$f$,p_items);
$q$;
create function pg_temp.denied(p_sql text) returns boolean language plpgsql as $d$
begin execute p_sql;return false;exception when others then return true;end;$d$;

do $$begin
 perform pg_temp.actor('96111111-1111-4111-8111-111111111111');
 -- 1000 pezzi dello stesso prodotto: rifiutato (prima era accettato).
 if not pg_temp.denied(pg_temp.order_sql('[{"product_id":"96000000-0000-4000-8000-000000000004","quantity":1000}]'))
 then raise exception 'Prank order of 1000 pieces accepted';end if;
 if not pg_temp.denied(pg_temp.order_sql('[{"product_id":"96000000-0000-4000-8000-000000000004","quantity":21}]'))
 then raise exception '21 pieces of one product accepted';end if;
 -- 20 + 11 = 31 pezzi in un ordine: rifiutato.
 if not pg_temp.denied(pg_temp.order_sql('[{"product_id":"96000000-0000-4000-8000-000000000004","quantity":20},{"product_id":"96000000-0000-4000-8000-000000000005","quantity":11}]'))
 then raise exception '31 pieces in one order accepted';end if;
 -- Limiti esatti: consentito.
 perform public.submit_individual_order('96000000-0000-4000-8000-000000000002','96000000-0000-4000-8000-000000000009',
  '[{"product_id":"96000000-0000-4000-8000-000000000004","quantity":20},{"product_id":"96000000-0000-4000-8000-000000000005","quantity":10}]',gen_random_uuid(),45,9,10,now());
 if (select sum(i.quantity) from public.order_items i join public.orders o on o.id=i.order_id
     where o.customer_id='96111111-1111-4111-8111-111111111111')<>30 then raise exception 'Order at the limit not saved';end if;
end;$$;

-- Il trigger esiste su ordini e carrelli di gruppo, e il client non puo' chiamarlo.
do $$begin
 if (select count(*) from pg_trigger where tgname='breakapp_customer_quantity_caps'
     and tgrelid in ('public.order_items'::regclass,'public.group_cart_items'::regclass))<>2
 then raise exception 'Quantity cap triggers missing';end if;
 if has_function_privilege('authenticated','app_private.enforce_customer_quantity_caps()','EXECUTE')
 then raise exception 'Client can execute the cap trigger function';end if;
end;$$;
reset role;
rollback;
