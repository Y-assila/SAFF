-- SAFF · Billing by hand (decision D-23, follows D-22).
-- Each shop has a "paid until" date (shop-local calendar). The SAFF team records cash and bank-transfer
-- payments, which move that date forward. Five days before it, the owner is reminded; seven days after
-- it (grace), a Plus shop gets no more WhatsApp messages until a payment is recorded. Nothing else stops:
-- the queue keeps working, so customers are never punished for a late payment. No job flips a flag: the
-- status is computed from the date, so a recorded payment takes effect at once.

alter table public.shop_plans add column paid_until date;
-- Existing shops: paid until the end of their trial.
update public.shop_plans p set paid_until = (coalesce(p.trial_ends_at, now()) at time zone s.timezone)::date
  from public.shops s where s.id = p.shop_id;
alter table public.shop_plans alter column paid_until set not null;
alter table public.shop_plans alter column paid_until set default (current_date + 30);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  months int not null check (months between 1 and 24),
  amount_mad numeric(10, 2) not null check (amount_mad >= 0 and amount_mad <= 1000000),
  method text not null check (method in ('cash', 'transfer', 'other')),
  paid_until_before date not null,
  paid_until_after date not null,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index payments_shop_idx on public.payments (shop_id, created_at desc);
alter table public.payments enable row level security; -- no policies: definer functions only
revoke all on public.payments from anon, authenticated, service_role;

-- 'paid' · 'ending' (5 days or less left) · 'grace' (ended, up to 7 days ago: WhatsApp still on) · 'lapsed'.
create function app.billing_status(p_shop uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when app.shop_today(p_shop) > p.paid_until + 7 then 'lapsed'
    when app.shop_today(p_shop) > p.paid_until then 'grace'
    when app.shop_today(p_shop) >= p.paid_until - 5 then 'ending'
    else 'paid' end
    from public.shop_plans p where p.shop_id = p_shop;
$$;

create function app.billing(p_shop uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'paid_until', p.paid_until,
    'status', app.billing_status(p_shop),
    'days_left', p.paid_until - app.shop_today(p_shop),
    'whatsapp_off_on', p.paid_until + 8)
    from public.shop_plans p where p.shop_id = p_shop;
$$;

-- A Plus shop past its grace gets no included messages (packs it bought still count).
create or replace function app.plan_allowance(p_shop uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when p.plan = 'plus' and app.billing_status(p_shop) <> 'lapsed'
              then p.barbers * ps.whatsapp_per_barber else 0 end
    from public.shop_plans p cross join public.platform_settings ps
   where p.shop_id = p_shop;
$$;

create or replace function app.whatsapp_month(p_shop uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'month', app.shop_month(p_shop),
    'plan', p.plan,
    'barbers', p.barbers,
    'trial_ends_at', p.trial_ends_at,
    'unpaid', p.plan = 'plus' and app.billing_status(p_shop) = 'lapsed',
    'included', coalesce(app.plan_allowance(p_shop), 0),
    'extra', coalesce(u.extra, 0),
    'limit', coalesce(app.plan_allowance(p_shop), 0) + coalesce(u.extra, 0),
    'sent', coalesce(u.sent, 0))
    from public.shop_plans p
    left join public.whatsapp_usage u on u.shop_id = p.shop_id and u.month = app.shop_month(p_shop)
   where p.shop_id = p_shop;
$$;

-- Held-back messages now say why: Basic, unpaid, or the month's limit.
create or replace function app.enqueue_notification(p_ticket public.tickets, p_type public.notification_type,
  p_dedupe_key text, p_template text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_month date; v_ok boolean; v_plan text; v_extra int;
begin
  if p_ticket.customer_phone is null then return; end if;
  if not coalesce((select whatsapp_enabled from public.shop_settings where shop_id = p_ticket.shop_id), false) then
    return;
  end if;
  insert into public.notifications (shop_id, ticket_id, notification_type, dedupe_key,
                                    recipient_phone, template_name, template_language)
  values (p_ticket.shop_id, p_ticket.id, p_type, coalesce(p_dedupe_key, ''),
          p_ticket.customer_phone, p_template, p_ticket.locale)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then return; end if; -- already queued once (dedupe)

  v_month := app.shop_month(p_ticket.shop_id);
  insert into public.whatsapp_usage (shop_id, month) values (p_ticket.shop_id, v_month) on conflict do nothing;
  update public.whatsapp_usage u set sent = sent + 1
   where u.shop_id = p_ticket.shop_id and u.month = v_month
     and u.sent < coalesce(app.plan_allowance(p_ticket.shop_id), 0) + u.extra
  returning true into v_ok;

  if v_ok is null then
    select plan into v_plan from public.shop_plans where shop_id = p_ticket.shop_id;
    select extra into v_extra from public.whatsapp_usage where shop_id = p_ticket.shop_id and month = v_month;
    update public.notifications
       set status = 'suppressed',
           error_code = case
             when coalesce(v_extra, 0) > 0 then 'quota_reached'
             when coalesce(v_plan, 'basic') = 'basic' then 'plan_basic'
             when app.billing_status(p_ticket.shop_id) = 'lapsed' then 'unpaid'
             else 'quota_reached' end
     where id = v_id;
  end if;
end $$;

-- ───────────────────────────── Owner ─────────────────────────────
create function public.get_subscription(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_shop_member(p_shop_id, array['owner']::public.shop_role[]) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  return app.billing(p_shop_id) || jsonb_build_object('plan', (select plan from public.shop_plans where shop_id = p_shop_id));
end $$;

create or replace function public.get_whatsapp_usage(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not app.is_shop_member(p_shop_id, array['owner']::public.shop_role[]) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  v := app.whatsapp_month(p_shop_id);
  -- Owners see messages and limits, never SAFF's costs.
  return v || jsonb_build_object(
    'held_back', (select count(*) from public.notifications n
                   where n.shop_id = p_shop_id and n.status = 'suppressed'
                     and n.error_code in ('quota_reached', 'plan_basic', 'unpaid')
                     and n.created_at >= ((v ->> 'month')::date::timestamp at time zone
                                          (select timezone from public.shops where id = p_shop_id))));
end $$;

-- ───────────────────────────── SAFF console ─────────────────────────────
-- A payment extends the subscription from its current end, or from today if it already ended.
create function public.admin_record_payment(p_shop_id uuid, p_months int, p_amount_mad numeric, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := app.require_platform_admin(); v_before date; v_after date; v_today date;
begin
  if p_months is null or p_months not between 1 and 24 or p_amount_mad is null or p_amount_mad < 0
     or p_amount_mad > 1000000 or p_method is null or p_method not in ('cash', 'transfer', 'other') then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  select paid_until into v_before from public.shop_plans where shop_id = p_shop_id for update;
  if not found then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  v_today := app.shop_today(p_shop_id);
  v_after := (greatest(v_before, v_today - 1) + make_interval(months => p_months))::date;
  update public.shop_plans set paid_until = v_after where shop_id = p_shop_id;
  insert into public.payments (shop_id, months, amount_mad, method, paid_until_before, paid_until_after, recorded_by)
  values (p_shop_id, p_months, round(p_amount_mad, 2), p_method, v_before, v_after, v_actor);
  perform app.audit(v_actor, 'payment_recorded', p_shop_id, null,
                    jsonb_build_object('months', p_months, 'amount_mad', round(p_amount_mad, 2), 'method', p_method,
                                       'paid_until', v_after));
  return app.billing(p_shop_id);
end $$;

create or replace function public.admin_get_shop(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_wa jsonb;
begin
  perform app.require_platform_admin();
  select jsonb_build_object(
    'id', s.id, 'name', s.name, 'slug', s.slug, 'address', s.address, 'phone', s.phone,
    'timezone', s.timezone, 'default_locale', s.default_locale, 'is_active', s.is_active, 'created_at', s.created_at,
    'wifi_name', st.wifi_name, 'wifi_password', st.wifi_password,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', u.id, 'email', u.email, 'role', m.role, 'added_at', m.created_at,
               'display_name', p.full_name,
               'last_sign_in_at', u.last_sign_in_at,
               'disabled', coalesce(u.banned_until > now(), false),
               'must_change_password', coalesce(u.raw_app_meta_data ->> 'must_change_password', '') = 'true',
               'is_platform_admin', exists (select 1 from public.platform_admins pa where pa.user_id = u.id))
             order by m.role, u.email)
        from public.shop_members m join auth.users u on u.id = m.user_id
        left join public.profiles p on p.id = u.id
       where m.shop_id = s.id), '[]'::jsonb))
    into v
    from public.shops s left join public.shop_settings st on st.shop_id = s.id
   where s.id = p_shop_id;
  if v is null then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  v_wa := app.whatsapp_month(p_shop_id);
  return v || jsonb_build_object(
    'whatsapp', v_wa || jsonb_build_object('cost_mad', app.whatsapp_cost((v_wa ->> 'sent')::bigint)),
    'billing', app.billing(p_shop_id),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('created_at', x.created_at, 'months', x.months, 'amount_mad', x.amount_mad,
                                          'method', x.method, 'paid_until_after', x.paid_until_after,
                                          'recorded_by', x.email) order by x.created_at desc)
        from (select py.*, u.email from public.payments py left join auth.users u on u.id = py.recorded_by
               where py.shop_id = p_shop_id order by py.created_at desc limit 24) x), '[]'::jsonb));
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
             app.billing_status(s.id) as billing_status
        from public.shops s) x), '[]'::jsonb);
end $$;

-- ───────────────────────────── Exposure ─────────────────────────────
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.is_shop_member(uuid, public.shop_role[]) to authenticated;

revoke execute on function public.get_subscription(uuid), public.admin_record_payment(uuid, int, numeric, text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_subscription(uuid), public.admin_record_payment(uuid, int, numeric, text)
  to authenticated;
