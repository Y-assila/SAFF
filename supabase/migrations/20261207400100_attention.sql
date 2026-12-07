-- SAFF · decision D-24: WhatsApp only for "your turn", and a "Needs attention" list in the console.
--
-- 1. Closing the day no longer sends a "queue closed" WhatsApp to every waiting customer. Their ticket
--    page already shows it, and a pile of fake tickets followed by a close would otherwise cost one
--    message each. A customer now gets a WhatsApp only when a barber calls them (or taps Resend link).
-- 2. admin_overview lists shops with far more tickets or WhatsApp messages today than usual.

create or replace function app.finish_session(p_session uuid, p_actor text, p_closed_by uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_qs public.queue_sessions;
  t public.tickets;
  v_count int := 0;
begin
  select * into v_qs from public.queue_sessions where id = p_session;

  for t in select * from public.tickets
           where queue_session_id = p_session and status in ('waiting', 'getting_ready', 'on_the_way', 'arrived')
           order by ticket_number loop
    perform app.assert_transition(t.status, 'expired', 'system');
    perform app.apply_status(t.id, 'expired');
    perform app.log_event(v_qs.shop_id, p_session, t.id, 'system', null, 'ticket_expired', t.status::text, 'expired', null);
    v_count := v_count + 1;
  end loop;

  if p_actor = 'system' then
    for t in select * from public.tickets where queue_session_id = p_session and status = 'in_service' loop
      -- Approved Q-1: completed is the only legal exit from in_service; deliberately bypasses the
      -- actor list (completed is barber-only) because no barber is present for a forgotten queue.
      perform app.apply_status(t.id, 'completed', 'auto_closed');
      perform app.log_event(v_qs.shop_id, p_session, t.id, 'system', null, 'service_auto_completed',
                            'in_service', 'completed', 'auto_closed');
    end loop;
  end if;

  update public.queue_lines set status = 'closed', closed_at = now()
   where queue_session_id = p_session and status <> 'closed';
  update public.queue_sessions set status = 'finished', closed_at = now(), closed_by = p_closed_by
   where id = p_session;
  perform app.log_event(v_qs.shop_id, p_session, null, p_actor, p_closed_by, 'queue_closed',
                        v_qs.status::text, 'finished', null, jsonb_build_object('expired_count', v_count));
  perform app.bump_session(p_session);
  return v_count;
end $$;

-- Shops whose day looks unusual: at least 30 tickets (or WhatsApp messages) today and at least three
-- times their usual day, the average of the days they opened in the last 28 days (0 for a new shop).
-- Computed when the console asks, like the billing status: no job, nothing stored.
create function app.shop_attention() returns jsonb
language sql stable security definer set search_path = '' as $$
  with shop_day as (
    select s.id, s.name, app.shop_today(s.id) as today from public.shops s where s.is_active
  ), days as (
    select qs.shop_id, qs.queue_date = d.today as is_today,
           (select count(*) from public.tickets t where t.queue_session_id = qs.id) as tickets,
           (select count(*) from public.notifications n join public.tickets t on t.id = n.ticket_id
             where t.queue_session_id = qs.id and n.status <> 'suppressed') as messages
      from public.queue_sessions qs join shop_day d on d.id = qs.shop_id
     where qs.queue_date between d.today - 28 and d.today
  ), per_shop as (
    select d.id as shop_id, d.name as shop_name,
           coalesce(sum(x.tickets) filter (where x.is_today), 0)::int as tickets_today,
           coalesce(round(avg(x.tickets) filter (where not x.is_today)), 0)::int as tickets_usual,
           coalesce(sum(x.messages) filter (where x.is_today), 0)::int as messages_today,
           coalesce(round(avg(x.messages) filter (where not x.is_today)), 0)::int as messages_usual
      from shop_day d join days x on x.shop_id = d.id
     group by d.id, d.name
  )
  select coalesce(jsonb_agg(row_to_json(q)::jsonb order by greatest(q.tickets_today, q.messages_today) desc), '[]'::jsonb)
    from (select p.*,
                 p.tickets_today >= 30 and p.tickets_today >= 3 * p.tickets_usual as tickets_unusual,
                 p.messages_today >= 30 and p.messages_today >= 3 * p.messages_usual as messages_unusual
            from per_shop p) q
   where q.tickets_unusual or q.messages_unusual;
$$;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_platform_admin();
  return jsonb_build_object(
    'shops_total', (select count(*) from public.shops),
    'shops_active', (select count(*) from public.shops where is_active),
    'queues_live', (select count(*) from public.queue_sessions where status in ('open', 'paused')),
    'tickets_today', (select count(*) from public.tickets t join public.queue_sessions qs on qs.id = t.queue_session_id
                       where qs.queue_date = app.shop_today(qs.shop_id)),
    'health', public.ops_health(),
    'attention', app.shop_attention(),
    'recent_actions', coalesce((
      select jsonb_agg(row_to_json(a)::jsonb order by a.created_at desc) from (
        select l.created_at, l.action, l.details, s.name as shop_name, l.shop_id,
               actor.email as actor_email, target.email as target_email
          from public.admin_audit_log l
          left join public.shops s on s.id = l.shop_id
          left join auth.users actor on actor.id = l.actor_id
          left join auth.users target on target.id = l.target_user_id
         order by l.created_at desc, l.id desc limit 20) a), '[]'::jsonb));
end $$;

revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.is_shop_member(uuid, public.shop_role[]) to authenticated;
