-- 2026-12-01 Ambrogio: quando si mette una chiusura del bar, tutti gli studenti
-- della scuola ricevono un avviso (tipo «Avviso della scuola», quindi push solo
-- a chi non l'ha spento). Chi ha un ordine annullato da una chiusura
-- straordinaria riceve già l'avviso dell'annullamento: a lui non arriva il
-- secondo. Il resto di close_bar_interval è invariato.
create or replace function app_private.closure_notice_text(p_date date,p_start time,p_end time,p_reason text,p_tz text)
returns text language sql stable set search_path='' as $$
 select
  case when p_date=(now() at time zone p_tz)::date then 'Oggi'
       when p_date=(now() at time zone p_tz)::date+1 then 'Domani'
       else (array['Domenica','Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato'])[extract(dow from p_date)::int+1]
         ||' '||extract(day from p_date)::int||' '||
         (array['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'])[extract(month from p_date)::int]
  end||' il bar è chiuso '||
  case when p_start<='06:00' and p_end>='23:00' then 'tutto il giorno'
       when p_end>='23:00' then 'dalle '||to_char(p_start,'HH24:MI')||' fino a fine giornata'
       when p_start<='06:00' then 'fino alle '||to_char(p_end,'HH24:MI')
       else 'dalle '||to_char(p_start,'HH24:MI')||' alle '||to_char(p_end,'HH24:MI') end||
  ': '||btrim(p_reason)||'.'
$$;
revoke all on function app_private.closure_notice_text(date,time,time,text,text) from public,anon,authenticated;

create or replace function public.close_bar_interval(p_bar_id uuid, p_date date, p_start time without time zone, p_end time without time zone, p_kind text, p_reason text)
 returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_school uuid;v_id uuid;v_tz text;x record;begin
 select b.school_id,s.timezone into v_school,v_tz from public.bars b join public.schools s on s.id=b.school_id where b.id=p_bar_id and b.is_active for update of b;
 if not app_private.can_operate_bar(v_school,p_kind='planned') or p_kind not in ('planned','extraordinary') or p_kind is null
  or p_date is null or p_date<(now() at time zone v_tz)::date or p_date>(now() at time zone v_tz)::date+365
  or p_start is null or p_end is null or p_start>=p_end or length(btrim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'Chiusura non valida o non autorizzata';end if;
 if exists(select 1 from public.bar_closures where bar_id=p_bar_id and service_date=p_date and reopened_at is null and starts_at<p_end and ends_at>p_start) then raise exception 'Chiusura già presente';end if;
 if p_kind='planned' and (public.preview_bar_closure(p_bar_id,p_date,p_start,p_end)->>'active_orders')::int>0 then raise exception 'Usa chiusura straordinaria per ordini attivi';end if;
 insert into public.bar_closures(school_id,bar_id,service_date,starts_at,ends_at,closure_type,reason,created_by)
 values(v_school,p_bar_id,p_date,p_start,p_end,p_kind,p_reason,auth.uid()) returning id into v_id;
 if p_kind='extraordinary' then
  for x in select o.id,'individual'::text kind from public.orders o join public.pickup_windows w on w.id=o.pickup_window_id
   where o.bar_id=p_bar_id and w.service_date=p_date and w.starts_at<p_end and w.ends_at>p_start and o.status not in ('cancelled','delivered','no_show')
   union all select o.id,'group' from public.group_orders o join public.pickup_windows w on w.id=o.pickup_window_id
   where o.bar_id=p_bar_id and w.service_date=p_date and w.starts_at<p_end and w.ends_at>p_start and o.status not in ('cancelled','delivered','no_show') order by 1 loop
   perform app_private.cancel_workflow_order(x.kind,x.id,'Chiusura straordinaria: '||p_reason,v_id);
  end loop;
 end if;
 -- Avviso a tutti gli studenti della scuola, tranne chi ha appena ricevuto
 -- l'annullamento del proprio ordine per questa stessa chiusura.
 insert into public.customer_notifications(school_id,user_id,event_type,message,delivery_event_key)
 select v_school,m.user_id,'school_announcement',
  app_private.closure_notice_text(p_date,p_start,p_end,p_reason,v_tz),
  'closure:'||v_id||':'||m.user_id
 from public.school_memberships m
 where m.school_id=v_school and m.membership_status='active'
  and m.user_id is distinct from auth.uid()
  and not exists(select 1 from public.customer_notifications n
   where n.user_id=m.user_id and n.created_at=now() and n.message like 'Ordine annullato: Chiusura straordinaria:%')
 on conflict(delivery_event_key) do nothing;
 insert into public.bar_service_events(school_id,bar_id,actor_id,action,details) values(v_school,p_bar_id,auth.uid(),'closure_created',jsonb_build_object('closure_id',v_id,'kind',p_kind));return v_id;
end;$function$;
