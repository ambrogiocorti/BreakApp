-- Regola per scuola "prenotazioni per oggi fino alle …" (20261215120000). Database CI usa e getta.
\set ON_ERROR_STOP on
begin;
reset role;
insert into auth.users(id,email,email_confirmed_at) values
 ('d7111111-1111-4111-8111-111111111111','orario-cliente@test.invalid',now()),
 ('d7222222-2222-4222-8222-222222222222','orario-admin@test.invalid',now()),
 ('d7333333-3333-4333-8333-333333333333','orario-altro-admin@test.invalid',now());
insert into public.schools(id,slug,name,latitude,longitude,max_unpaid_orders_per_customer) values
 ('d7000000-0000-4000-8000-000000000001','orario-school','Scuola orario',45,9,10),
 ('d7000000-0000-4000-8000-000000000011','orario-altra','Altra scuola',45,9,10);
insert into public.bars(id,school_id,name) values('d7000000-0000-4000-8000-000000000002','d7000000-0000-4000-8000-000000000001','Bar orario');
insert into public.categories(id,school_id,bar_id,name) values('d7000000-0000-4000-8000-000000000003','d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000002','Cibo');
insert into public.products(id,school_id,bar_id,category_id,name,price_cents) values
 ('d7000000-0000-4000-8000-000000000004','d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000002','d7000000-0000-4000-8000-000000000003','Panino',250);
insert into public.daily_stock(school_id,bar_id,product_id,service_date,capacity)
 select p.school_id,p.bar_id,p.id,(now() at time zone 'Europe/Rome')::date+d,5000
 from public.products p cross join generate_series(0,1) d where p.bar_id='d7000000-0000-4000-8000-000000000002';
insert into public.bar_opening_hours(school_id,bar_id,weekday,starts_at,ends_at)
 select 'd7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000002',d,'00:00','23:59' from generate_series(0,6) d;
-- Fascia di oggi alla fine della giornata (sempre futura salvo esecuzione dopo le 23:58) e fascia di domani.
insert into public.pickup_windows(id,school_id,bar_id,service_date,starts_at,ends_at) values
 ('d7000000-0000-4000-8000-000000000009','d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000002',(now() at time zone 'Europe/Rome')::date,'23:58','23:59'),
 ('d7000000-0000-4000-8000-000000000010','d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000002',(now() at time zone 'Europe/Rome')::date+1,'12:00','12:15');
insert into public.school_memberships(id,school_id,user_id,membership_status) values
 ('d7000000-0000-4000-8000-000000000020','d7000000-0000-4000-8000-000000000001','d7222222-2222-4222-8222-222222222222','active'),
 ('d7000000-0000-4000-8000-000000000021','d7000000-0000-4000-8000-000000000011','d7333333-3333-4333-8333-333333333333','active');
insert into public.role_assignments(membership_id,role_code) values
 ('d7000000-0000-4000-8000-000000000020','school_admin'),
 ('d7000000-0000-4000-8000-000000000021','school_admin');
create function pg_temp.actor(p_user uuid,p_aal text default 'aal1') returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub',p_user::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','aal',p_aal,'sub',p_user,'is_anonymous',false)::text,true);
end;$$;
create function pg_temp.order_sql(p_window text) returns text language sql as $q$
 select format($f$select public.submit_individual_order('d7000000-0000-4000-8000-000000000002',%L,'[{"product_id":"d7000000-0000-4000-8000-000000000004","quantity":1}]'::jsonb,gen_random_uuid(),45,9,10,now())$f$,p_window);
$q$;
create function pg_temp.denied(p_sql text) returns boolean language plpgsql as $d$
begin execute p_sql;return false;exception when others then return true;end;$d$;

do $$begin
 -- Nessun limite (scuole come prima): si prenota per oggi.
 perform pg_temp.actor('d7111111-1111-4111-8111-111111111111');
 if pg_temp.denied(pg_temp.order_sql('d7000000-0000-4000-8000-000000000009'))
 then raise exception 'Same-day order refused without a cutoff';end if;

 -- Solo l'Admin della scuola, con 2FA, imposta l'orario.
 if not pg_temp.denied($s$select public.set_school_same_day_booking_until('d7000000-0000-4000-8000-000000000001','00:00')$s$)
 then raise exception 'Customer changed the cutoff';end if;
 perform pg_temp.actor('d7222222-2222-4222-8222-222222222222');
 if not pg_temp.denied($s$select public.set_school_same_day_booking_until('d7000000-0000-4000-8000-000000000001','00:00')$s$)
 then raise exception 'Admin without 2FA changed the cutoff';end if;
 perform pg_temp.actor('d7333333-3333-4333-8333-333333333333','aal2');
 if not pg_temp.denied($s$select public.set_school_same_day_booking_until('d7000000-0000-4000-8000-000000000001','00:00')$s$)
 then raise exception 'Admin of another school changed the cutoff';end if;
 perform pg_temp.actor('d7222222-2222-4222-8222-222222222222','aal2');
 perform public.set_school_same_day_booking_until('d7000000-0000-4000-8000-000000000001','00:00');
 if (select same_day_booking_until from public.schools where id='d7000000-0000-4000-8000-000000000001')<>'00:00'
 then raise exception 'Cutoff not saved';end if;
 if (select same_day_booking_until from public.schools where id='d7000000-0000-4000-8000-000000000011') is not null
 then raise exception 'Cutoff leaked to another school';end if;

 -- Oltre l'orario: oggi rifiutato, domani consentito.
 perform pg_temp.actor('d7111111-1111-4111-8111-111111111111');
 if not pg_temp.denied(pg_temp.order_sql('d7000000-0000-4000-8000-000000000009'))
 then raise exception 'Same-day order accepted after the cutoff';end if;
 if pg_temp.denied(pg_temp.order_sql('d7000000-0000-4000-8000-000000000010'))
 then raise exception 'Next-day order refused by the same-day cutoff';end if;

 -- Togliere il limite riporta il comportamento di prima.
 perform pg_temp.actor('d7222222-2222-4222-8222-222222222222','aal2');
 perform public.set_school_same_day_booking_until('d7000000-0000-4000-8000-000000000001',null);
 perform pg_temp.actor('d7111111-1111-4111-8111-111111111111');
 if pg_temp.denied(pg_temp.order_sql('d7000000-0000-4000-8000-000000000009'))
 then raise exception 'Same-day order refused after removing the cutoff';end if;
end;$$;

do $$begin
 if (select count(*) from pg_trigger where tgname='breakapp_same_day_booking_cutoff'
     and tgrelid in ('public.orders'::regclass,'public.group_drafts'::regclass,'public.group_orders'::regclass))<>3
 then raise exception 'Same-day cutoff triggers missing';end if;
 if has_function_privilege('authenticated','app_private.enforce_same_day_booking_cutoff()','EXECUTE')
 then raise exception 'Client can execute the cutoff trigger function';end if;
 if has_function_privilege('anon','public.set_school_same_day_booking_until(uuid,time without time zone)','EXECUTE')
 then raise exception 'Anonymous users can change the cutoff';end if;
end;$$;
reset role;
rollback;
