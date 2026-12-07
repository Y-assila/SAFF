-- SAFF · Monthly WhatsApp limit per shop (decision D-22, follows D-21).
-- Plans are priced per barber: Basic (no WhatsApp) and Plus (300 messages per barber per month).
-- Every WhatsApp message a shop sends counts against its month (shop-local calendar). When the limit is
-- reached, or on Basic, the message is recorded as suppressed ('quota_reached' / 'plan_basic') and never
-- reaches Meta: the customer still sees his turn live on the ticket page. The check runs in the
-- database, in the same transaction that queues the message, so nothing can go past the limit and
-- Meta's bill per shop can never exceed what its plan covers.

-- ───────────────────────────── Platform pricing (one row) ─────────────────────────────
create table public.platform_settings (
  id boolean primary key default true check (id),
  whatsapp_price_mad numeric(6, 3) not null default 0.230 check (whatsapp_price_mad between 0 and 100),
  whatsapp_per_barber int not null default 300 check (whatsapp_per_barber between 0 and 100000),
  updated_at timestamptz not null default now()
);
insert into public.platform_settings default values;
create trigger platform_settings_touch before update on public.platform_settings
  for each row execute function app.touch_updated_at();
alter table public.platform_settings enable row level security; -- no policies: definer functions only
revoke all on public.platform_settings from anon, authenticated, service_role;

-- ───────────────────────────── Plan per shop ─────────────────────────────
create table public.shop_plans (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  plan text not null default 'plus' check (plan in ('basic', 'plus')),
  barbers int not null default 1 check (barbers between 1 and 50),
  trial_ends_at timestamptz default (now() + interval '30 days'),
  updated_at timestamptz not null default now()
);
create trigger shop_plans_touch before update on public.shop_plans
  for each row execute function app.touch_updated_at();
alter table public.shop_plans enable row level security; -- no policies: definer functions only
revoke all on public.shop_plans from anon, authenticated, service_role;

-- New shops start on Plus for a 30-day trial.
create function app.create_default_shop_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shop_plans (shop_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger shops_default_plan after insert on public.shops
  for each row execute function app.create_default_shop_plan();

-- Shops that already exist: Plus, a fresh 30-day trial, one paid barber per member.
insert into public.shop_plans (shop_id, barbers)
select s.id, least(50, greatest(1, (select count(*) from public.shop_members m where m.shop_id = s.id)))
  from public.shops s
on conflict do nothing;

-- ───────────────────────────── Usage per shop and month ─────────────────────────────
create table public.whatsapp_usage (
  shop_id uuid not null references public.shops(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  sent int not null default 0 check (sent >= 0),
  extra int not null default 0 check (extra >= 0), -- packs bought for this month
  primary key (shop_id, month)
);
alter table public.whatsapp_usage enable row level security; -- no policies: definer functions only
revoke all on public.whatsapp_usage from anon, authenticated, service_role;

-- The first day of the shop's current month, in its own time zone.
create function app.shop_month(p_shop uuid) returns date
language sql stable security definer set search_path = '' as $$
  select date_trunc('month', now() at time zone s.timezone)::date from public.shops s where s.id = p_shop;
$$;

-- The messages the plan includes this month (packs come on top).
create function app.plan_allowance(p_shop uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when p.plan = 'plus' then p.barbers * ps.whatsapp_per_barber else 0 end
    from public.shop_plans p cross join public.platform_settings ps
   where p.shop_id = p_shop;
$$;

-- What a shop has used and may use this month.
create function app.whatsapp_month(p_shop uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'month', app.shop_month(p_shop),
    'plan', p.plan,
    'barbers', p.barbers,
    'trial_ends_at', p.trial_ends_at,
    'included', coalesce(app.plan_allowance(p_shop), 0),
    'extra', coalesce(u.extra, 0),
    'limit', coalesce(app.plan_allowance(p_shop), 0) + coalesce(u.extra, 0),
    'sent', coalesce(u.sent, 0))
    from public.shop_plans p
    left join public.whatsapp_usage u on u.shop_id = p.shop_id and u.month = app.shop_month(p_shop)
   where p.shop_id = p_shop;
$$;

-- Every WhatsApp message goes through here. A message that fits the month takes one unit, atomically
-- (the conditional UPDATE serializes concurrent sends for the same shop); otherwise it is kept in the
-- outbox as suppressed, so the owner and the SAFF team can see what the limit held back.
create or replace function app.enqueue_notification(p_ticket public.tickets, p_type public.notification_type,
  p_dedupe_key text, p_template text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_month date; v_ok boolean; v_plan text;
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
    update public.notifications
       set status = 'suppressed',
           error_code = case when coalesce(v_plan, 'basic') = 'basic'
                                  and (select extra from public.whatsapp_usage
                                        where shop_id = p_ticket.shop_id and month = v_month) = 0
                             then 'plan_basic' else 'quota_reached' end
     where id = v_id;
  end if;
end $$;

-- ───────────────────────────── Owner: this month's usage ─────────────────────────────
create function public.get_whatsapp_usage(p_shop_id uuid) returns jsonb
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
                     and n.error_code in ('quota_reached', 'plan_basic')
                     and n.created_at >= ((v ->> 'month')::date::timestamp at time zone
                                          (select timezone from public.shops where id = p_shop_id))));
end $$;

-- ───────────────────────────── SAFF console ─────────────────────────────
create function app.whatsapp_cost(p_sent bigint) returns numeric
language sql stable security definer set search_path = '' as $$
  select round(p_sent * whatsapp_price_mad, 2) from public.platform_settings;
$$;

create function public.admin_get_whatsapp_pricing() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_platform_admin();
  return (select jsonb_build_object('price_mad', whatsapp_price_mad, 'per_barber', whatsapp_per_barber,
                                    'updated_at', updated_at)
            from public.platform_settings);
end $$;

-- When Meta changes its rate, the team updates one number here; no code change.
create function public.admin_set_whatsapp_pricing(p_price_mad numeric, p_per_barber int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := app.require_platform_admin();
begin
  if p_price_mad is null or p_per_barber is null then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  begin
    update public.platform_settings set whatsapp_price_mad = p_price_mad, whatsapp_per_barber = p_per_barber
     where id; -- the API refuses an UPDATE without WHERE (safeupdate)
  exception when check_violation or numeric_value_out_of_range then
    raise exception 'invalid_input' using errcode = 'P0001';
  end;
  perform app.audit(v_actor, 'whatsapp_pricing_changed', null, null,
                    jsonb_build_object('price_mad', p_price_mad, 'per_barber', p_per_barber));
  return jsonb_build_object('result', 'updated');
end $$;

create function public.admin_set_shop_plan(p_shop_id uuid, p_plan text, p_barbers int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := app.require_platform_admin();
begin
  if p_plan is null or p_barbers is null then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  begin
    update public.shop_plans set plan = p_plan, barbers = p_barbers where shop_id = p_shop_id;
  exception when check_violation then
    raise exception 'invalid_input' using errcode = 'P0001';
  end;
  if not found then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  perform app.audit(v_actor, 'plan_changed', p_shop_id, null,
                    jsonb_build_object('plan', p_plan, 'barbers', p_barbers));
  return jsonb_build_object('result', 'updated');
end $$;

-- A pack adds messages to the shop's current month only.
create function public.admin_add_whatsapp_pack(p_shop_id uuid, p_messages int default 100) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := app.require_platform_admin(); v_month date;
begin
  if p_messages is null or p_messages not between 1 and 10000 then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  v_month := app.shop_month(p_shop_id);
  if v_month is null then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  insert into public.whatsapp_usage (shop_id, month, extra) values (p_shop_id, v_month, p_messages)
  on conflict (shop_id, month) do update set extra = public.whatsapp_usage.extra + excluded.extra;
  perform app.audit(v_actor, 'whatsapp_pack_added', p_shop_id, null,
                    jsonb_build_object('messages', p_messages, 'month', v_month));
  return app.whatsapp_month(p_shop_id);
end $$;

-- The shop page now carries its plan and this month's WhatsApp use and cost.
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
  return v || jsonb_build_object('whatsapp', v_wa || jsonb_build_object(
    'cost_mad', app.whatsapp_cost((v_wa ->> 'sent')::bigint)));
end $$;

-- The shop list shows each shop's plan and this month's messages.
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
             (app.whatsapp_month(s.id) ->> 'limit')::int as whatsapp_limit
        from public.shops s) x), '[]'::jsonb);
end $$;

-- ───────────────────────────── Exposure ─────────────────────────────
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.is_shop_member(uuid, public.shop_role[]) to authenticated;

revoke execute on function public.get_whatsapp_usage(uuid), public.admin_get_whatsapp_pricing(),
  public.admin_set_whatsapp_pricing(numeric, int), public.admin_set_shop_plan(uuid, text, int),
  public.admin_add_whatsapp_pack(uuid, int)
  from public, anon, authenticated, service_role;
grant execute on function public.get_whatsapp_usage(uuid), public.admin_get_whatsapp_pricing(),
  public.admin_set_whatsapp_pricing(numeric, int), public.admin_set_shop_plan(uuid, text, int),
  public.admin_add_whatsapp_pack(uuid, int)
  to authenticated;
