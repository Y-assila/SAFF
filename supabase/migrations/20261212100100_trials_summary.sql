-- SAFF · decision D-25: trials in the console, and a monthly summary for owners.
--
-- A shop is on trial until its first recorded payment; the trial ends on its "paid until" date (D-23).
-- The console lists shops on trial with how much they used SAFF lately, so the team knows whom to call.
-- Owners get the month's numbers (customers served, average wait, no-shows, per barber), so they see
-- what SAFF does for them. Everything is computed on request from tickets, which keep their timestamps
-- after anonymisation; nothing is stored and no customer data is returned.

-- ───────────────────────────── Trials ─────────────────────────────
create function app.on_trial(p_shop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.payments where shop_id = p_shop);
$$;

create or replace function app.billing(p_shop uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'paid_until', p.paid_until,
    'status', app.billing_status(p_shop),
    'days_left', p.paid_until - app.shop_today(p_shop),
    'whatsapp_off_on', p.paid_until + 8,
    'on_trial', app.on_trial(p_shop))
    from public.shop_plans p where p.shop_id = p_shop;
$$;

-- Active shops still on trial, ending soonest first. Usage over the last 7 days (shop calendar) shows
-- whether they adopted SAFF; the owner's email and the shop phone are for the sales call.
create function app.trials() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.paid_until, x.shop_name), '[]'::jsonb) from (
    select s.id as shop_id, s.name as shop_name, s.phone as shop_phone, p.plan, p.paid_until,
           p.paid_until - app.shop_today(s.id) as days_left,
           (select u.email from public.shop_members m join auth.users u on u.id = m.user_id
             where m.shop_id = s.id and m.role = 'owner' order by m.created_at limit 1) as owner_email,
           (select count(*) from public.queue_sessions qs
             where qs.shop_id = s.id and qs.queue_date > app.shop_today(s.id) - 7)::int as days_open_7d,
           (select count(*) from public.tickets t join public.queue_sessions qs on qs.id = t.queue_session_id
             where qs.shop_id = s.id and qs.queue_date > app.shop_today(s.id) - 7
               and t.status = 'completed')::int as served_7d
      from public.shops s join public.shop_plans p on p.shop_id = s.id
     where s.is_active and app.on_trial(s.id)) x;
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
    'trials', app.trials(),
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

create or replace function public.admin_list_shops() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_platform_admin();
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.name) from (
      select s.id, s.name, s.slug, s.is_active, s.created_at,
             (select count(*) from public.shop_members m where m.shop_id = s.id) as members,
             (select qs.status from public.queue_sessions qs
               where qs.shop_id = s.id and qs.queue_date = app.shop_today(s.id)) as queue_today,
             (select count(*) from public.tickets t join public.queue_sessions qs on qs.id = t.queue_session_id
               where qs.shop_id = s.id and qs.queue_date = app.shop_today(s.id)) as tickets_today,
             (select plan from public.shop_plans p where p.shop_id = s.id) as plan,
             coalesce((select sent from public.whatsapp_usage u
                        where u.shop_id = s.id and u.month = app.shop_month(s.id)), 0) as whatsapp_sent,
             (app.whatsapp_month(s.id) ->> 'limit')::int as whatsapp_limit,
             (select paid_until from public.shop_plans p where p.shop_id = s.id) as paid_until,
             app.billing_status(s.id) as billing_status,
             app.on_trial(s.id) as on_trial
        from public.shops s) x), '[]'::jsonb);
end $$;

-- ───────────────────────────── Monthly summary ─────────────────────────────
-- One month of a shop (shop-local days, by queue day). The wait is from joining to the start of the
-- haircut, for customers who were served; implausible values (clock or data errors) are left out.
create function app.month_stats(p_shop uuid, p_month date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (
    select tk.status, tk.joined_at, tk.service_started_at, l.barber_id, l.display_name
      from public.queue_sessions qs
      join public.tickets tk on tk.queue_session_id = qs.id
      left join public.queue_lines l on l.id = tk.line_id
     where qs.shop_id = p_shop
       and qs.queue_date >= p_month and qs.queue_date < (p_month + interval '1 month')::date
  ), served as (
    select *, extract(epoch from service_started_at - joined_at) / 60 as wait_min from t
     where status = 'completed'
  )
  select jsonb_build_object(
    'month', p_month,
    'days_open', (select count(*) from public.queue_sessions qs where qs.shop_id = p_shop
                    and qs.queue_date >= p_month and qs.queue_date < (p_month + interval '1 month')::date),
    'served', (select count(*) from served),
    'avg_wait_min', (select round(avg(wait_min))::int from served where wait_min between 0 and 480),
    'no_show', (select count(*) from t where status in ('skipped', 'expired')),
    'cancelled', (select count(*) from t where status = 'cancelled'),
    'whatsapp_sent', coalesce((select sent from public.whatsapp_usage u where u.shop_id = p_shop and u.month = p_month), 0),
    'barbers', coalesce((
      select jsonb_agg(jsonb_build_object('name', b.name, 'served', b.served, 'avg_wait_min', b.avg_wait_min)
                       order by b.served desc, b.name)
        from (select coalesce(max(pr.full_name), max(s.display_name)) as name, count(*) as served,
                     round(avg(s.wait_min) filter (where s.wait_min between 0 and 480))::int as avg_wait_min
                from served s left join public.profiles pr on pr.id = s.barber_id
               where s.display_name is not null
               group by coalesce(s.barber_id::text, s.display_name)) b), '[]'::jsonb));
$$;

-- Owners only. p_month: any day of the month (default: this month); never the future, at most 24 months back.
create function public.get_month_summary(p_shop_id uuid, p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_this date; v_month date;
begin
  if not app.is_shop_member(p_shop_id, array['owner']::public.shop_role[]) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  v_this := app.shop_month(p_shop_id);
  v_month := coalesce(date_trunc('month', p_month)::date, v_this);
  if v_month > v_this or v_month < (v_this - interval '24 months')::date then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  return app.month_stats(p_shop_id, v_month)
      || jsonb_build_object('previous', app.month_stats(p_shop_id, (v_month - interval '1 month')::date) - 'barbers');
end $$;

-- ───────────────────────────── Exposure ─────────────────────────────
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.is_shop_member(uuid, public.shop_role[]) to authenticated;

revoke execute on function public.get_month_summary(uuid, date) from public, anon, authenticated, service_role;
grant execute on function public.get_month_summary(uuid, date) to authenticated;
