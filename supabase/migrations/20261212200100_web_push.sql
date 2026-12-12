-- SAFF · decision D-26: free web push notifications for "your turn".
--
-- A customer can turn on notifications on the ticket page. When a barber calls them, a push goes out
-- instead of the paid WhatsApp message, on any plan (Basic shops included). If the push cannot be
-- delivered (subscription gone, push service error, notifications turned off), the WhatsApp message is
-- sent at once as before, within the shop's plan and monthly limit. Pushes never count against it.
-- A subscription belongs to one ticket and is deleted when the ticket ends.

create table public.push_subscriptions (
  ticket_id uuid primary key,
  shop_id uuid not null,
  endpoint text not null check (char_length(endpoint) between 10 and 1000 and endpoint ~ '^https?://'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{86,88}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{21,24}$'),
  created_at timestamptz not null default now(),
  foreign key (ticket_id, shop_id) references public.tickets (id, shop_id) on delete cascade
);
alter table public.push_subscriptions enable row level security; -- no policies: definer functions only
revoke all on public.push_subscriptions from anon, authenticated, service_role;

alter table public.notifications add column channel text not null default 'whatsapp'
  check (channel in ('whatsapp', 'push'));
alter table public.notifications drop constraint notifications_ticket_id_notification_type_dedupe_key_key;
alter table public.notifications add constraint notifications_once_per_channel
  unique (ticket_id, notification_type, dedupe_key, channel);

-- ───────────────────────────── Queueing ─────────────────────────────
-- The WhatsApp path, unchanged (D-21..D-23): plan, monthly limit, payment.
create function app.enqueue_whatsapp(p_ticket public.tickets, p_type public.notification_type,
  p_dedupe_key text, p_template text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_month date; v_ok boolean; v_plan text; v_extra int;
begin
  if p_ticket.customer_phone is null then return; end if;
  if not coalesce((select whatsapp_enabled from public.shop_settings where shop_id = p_ticket.shop_id), false) then
    return;
  end if;
  insert into public.notifications (shop_id, ticket_id, notification_type, dedupe_key,
                                    recipient_phone, template_name, template_language, channel)
  values (p_ticket.shop_id, p_ticket.id, p_type, coalesce(p_dedupe_key, ''),
          p_ticket.customer_phone, p_template, p_ticket.locale, 'whatsapp')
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

-- "Your turn" goes by push when the customer turned it on; everything else by WhatsApp.
create or replace function app.enqueue_notification(p_ticket public.tickets, p_type public.notification_type,
  p_dedupe_key text, p_template text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_type = 'turn_approaching' and exists (select 1 from public.push_subscriptions where ticket_id = p_ticket.id) then
    insert into public.notifications (shop_id, ticket_id, notification_type, dedupe_key, template_name, template_language, channel)
    values (p_ticket.shop_id, p_ticket.id, p_type, coalesce(p_dedupe_key, ''), p_template, p_ticket.locale, 'push')
    on conflict do nothing;
    return;
  end if;
  perform app.enqueue_whatsapp(p_ticket, p_type, p_dedupe_key, p_template);
end $$;

-- A push that could not be delivered becomes the WhatsApp message it replaced (same dedupe key).
create function app.push_fallback(p_notification uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_n public.notifications; v_t public.tickets;
begin
  select * into v_n from public.notifications where id = p_notification and channel = 'push';
  if not found then return; end if;
  select * into v_t from public.tickets where id = v_n.ticket_id;
  perform app.enqueue_whatsapp(v_t, v_n.notification_type, v_n.dedupe_key, v_n.template_name);
end $$;

-- ───────────────────────────── Dispatcher ─────────────────────────────
create or replace function public.claim_notifications(p_limit int default 20) returns setof jsonb
language plpgsql security definer set search_path = '' as $$
declare r record; v_reason text;
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'invalid_limit' using errcode = 'P0001';
  end if;

  -- A dispatcher that died mid-send leaves rows in 'sending': release them after 5 minutes.
  update public.notifications set status = 'pending', locked_at = null
   where status = 'sending' and locked_at < now() - interval '5 minutes';

  for r in
    select n.id, n.channel, n.notification_type, n.dedupe_key, n.recipient_phone, n.template_name, n.template_language,
           ps.endpoint, ps.p256dh, ps.auth, t.locale,
           n.attempts, t.id as ticket_id, t.ticket_number, t.ticket_code, t.token_version, t.status as ticket_status,
           t.anonymized_at, s.name as shop_name, ss.whatsapp_enabled, ss.grace_period_minutes
      from public.notifications n
      join public.tickets t on t.id = n.ticket_id
      join public.shops s on s.id = n.shop_id
      join public.shop_settings ss on ss.shop_id = n.shop_id
      left join public.push_subscriptions ps on ps.ticket_id = n.ticket_id
     where n.status = 'pending' and n.next_attempt_at <= now()
     order by n.next_attempt_at, n.created_at
     limit p_limit
     for update of n skip locked
  loop
    v_reason := case
      -- Push (D-26): the customer turned it on; the shop's WhatsApp switch does not apply.
      when r.channel = 'push' and r.anonymized_at is not null then 'no_recipient'
      when r.channel = 'push' and r.ticket_status not in ('getting_ready', 'on_the_way', 'arrived') then 'no_longer_called'
      when r.channel = 'push' and r.endpoint is null then 'no_subscription'
      when r.channel = 'push' then null
      when not r.whatsapp_enabled then 'whatsapp_disabled'
      when r.anonymized_at is not null or r.recipient_phone is null then 'no_recipient'
      when r.notification_type = 'turn_approaching'
           and r.ticket_status not in ('getting_ready', 'on_the_way', 'arrived') then 'no_longer_called'
      when r.notification_type = 'link_resent' and r.dedupe_key like 'v%'
           and r.dedupe_key <> 'v' || r.token_version then 'link_superseded'
      else null end;

    if v_reason is not null then
      update public.notifications set status = 'suppressed', error_code = v_reason, locked_at = null where id = r.id;
      if v_reason = 'no_subscription' then perform app.push_fallback(r.id); end if; -- turned off since: WhatsApp
      continue;
    end if;

    update public.notifications set status = 'sending', locked_at = now(), attempts = attempts + 1 where id = r.id;
    return next jsonb_build_object(
      'id', r.id, 'notification_type', r.notification_type, 'recipient_phone', r.recipient_phone,
      'template_name', r.template_name, 'template_language', r.template_language, 'attempt', r.attempts + 1,
      'ticket_id', r.ticket_id, 'ticket_number', r.ticket_number, 'ticket_code', r.ticket_code, 'token_version', r.token_version,
      'shop_name', r.shop_name, 'grace_period_minutes', r.grace_period_minutes,
      'channel', r.channel, 'locale', r.locale)
      || case when r.channel = 'push'
              then jsonb_build_object('endpoint', r.endpoint, 'p256dh', r.p256dh, 'auth', r.auth) else '{}'::jsonb end;
  end loop;
end $$;

create or replace function public.mark_notification_failed(p_id uuid, p_error_code text, p_error_message text, p_retryable boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v_attempts int; v_message text; v_channel text; v_ticket uuid;
begin
  -- Error text is stored for operators: cap it and redact anything that looks like a phone number.
  v_message := left(regexp_replace(coalesce(p_error_message, ''), '\+?[0-9][0-9 ]{7,}[0-9]', '[redacted]', 'g'), 300);
  select attempts, channel, ticket_id into v_attempts, v_channel, v_ticket
    from public.notifications where id = p_id and status = 'sending' for update;
  if not found then return 'not_sending'; end if;

  -- A push is never retried: the customer gets the WhatsApp message instead, right away (D-26).
  if coalesce(p_retryable, false) and v_attempts < 5 and v_channel = 'whatsapp' then
    update public.notifications
       set status = 'pending', locked_at = null, error_code = left(p_error_code, 60), error_message = v_message,
           next_attempt_at = now() + make_interval(mins => (array[1, 5, 15, 60])[v_attempts])
     where id = p_id;
    return 'retry_scheduled';
  end if;

  update public.notifications
     set status = 'failed', locked_at = null, failed_at = now(), error_code = left(p_error_code, 60), error_message = v_message
   where id = p_id;
  if v_channel = 'push' then
    if p_error_code = 'push_gone' then delete from public.push_subscriptions where ticket_id = v_ticket; end if;
    perform app.push_fallback(p_id);
  end if;
  return 'failed';
end $$;

-- ───────────────────────────── Customer (service role, after token verification) ─────────────────────────────
create function public.customer_save_push(p_ticket_id uuid, p_token_version int, p_endpoint text, p_p256dh text, p_auth text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_t public.tickets;
begin
  v_t := app.customer_ticket(p_ticket_id, p_token_version, false);
  if v_t.status not in ('waiting', 'getting_ready', 'on_the_way', 'arrived') then
    raise exception 'invalid_transition' using errcode = 'P0001', detail = v_t.status::text || ' -> push';
  end if;
  insert into public.push_subscriptions (ticket_id, shop_id, endpoint, p256dh, auth)
  values (v_t.id, v_t.shop_id, p_endpoint, p_p256dh, p_auth)
  on conflict (ticket_id) do update set endpoint = excluded.endpoint, p256dh = excluded.p256dh,
                                        auth = excluded.auth, created_at = now();
  return jsonb_build_object('result', 'push_on');
end $$;

create function public.customer_delete_push(p_ticket_id uuid, p_token_version int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_t public.tickets;
begin
  v_t := app.customer_ticket(p_ticket_id, p_token_version, false);
  delete from public.push_subscriptions where ticket_id = v_t.id;
  return jsonb_build_object('result', 'push_off');
end $$;

-- ───────────────────────────── Housekeeping ─────────────────────────────
-- A subscription is only useful while its ticket waits: delete it once the ticket has ended.
create function app.job_prune_push() returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  delete from public.push_subscriptions ps using public.tickets t
   where t.id = ps.ticket_id and t.status in ('completed', 'skipped', 'cancelled', 'expired');
  get diagnostics v_count = row_count;
  return v_count;
end $$;
select cron.schedule('saff-prune-push', '37 * * * *', 'select app.job_prune_push()');

-- Console numbers stay about WhatsApp (what costs money); pushes are counted on their own.
create or replace function app.shop_attention() returns jsonb
language sql stable security definer set search_path = '' as $$
  with shop_day as (
    select s.id, s.name, app.shop_today(s.id) as today from public.shops s where s.is_active
  ), days as (
    select qs.shop_id, qs.queue_date = d.today as is_today,
           (select count(*) from public.tickets t where t.queue_session_id = qs.id) as tickets,
           (select count(*) from public.notifications n join public.tickets t on t.id = n.ticket_id
             where t.queue_session_id = qs.id and n.channel = 'whatsapp' and n.status <> 'suppressed') as messages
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

create or replace function public.ops_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  select jsonb_build_object(
    'checked_at', now(),
    'outbox', jsonb_build_object(
      'pending_overdue', (select count(*) from public.notifications where status = 'pending' and next_attempt_at < now() - interval '5 minutes'),
      'sending_stuck',   (select count(*) from public.notifications where status = 'sending' and locked_at < now() - interval '5 minutes'),
      'sent_24h',        (select count(*) from public.notifications where channel = 'whatsapp' and sent_at > now() - interval '24 hours'),
      'failed_24h',      (select count(*) from public.notifications where channel = 'whatsapp' and failed_at > now() - interval '24 hours'),
      'push_sent_24h',   (select count(*) from public.notifications where channel = 'push' and sent_at > now() - interval '24 hours'),
      'dispatch_configured', (select count(*) = 2 from vault.secrets where name in ('saff_dispatch_url', 'saff_dispatch_secret'))),
    'queues', jsonb_build_object(
      'live',  (select count(*) from public.queue_sessions where status in ('open', 'paused')),
      'stale', (select count(*) from public.queue_sessions qs join public.shops s on s.id = qs.shop_id
                 where qs.status in ('open', 'paused') and (now() at time zone s.timezone) >= (qs.queue_date + 1) + time '04:00')),
    'retention', jsonb_build_object(
      'overdue_anonymisation', (select count(*) from public.tickets t join public.shop_settings ss on ss.shop_id = t.shop_id
                                 where t.anonymized_at is null and t.status in ('completed', 'skipped', 'cancelled', 'expired')
                                   and t.created_at < now() - make_interval(days => ss.pii_retention_days + 1))),
    'jobs', coalesce((select jsonb_object_agg(j.jobname, jsonb_build_object(
               'schedule', j.schedule, 'active', j.active,
               'last_status', (select d.status from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1),
               'last_run', (select d.start_time from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1),
               'failures_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.status = 'failed'
                                  and d.start_time > now() - interval '24 hours')))
             from cron.job j where j.jobname like 'saff-%'), '{}'::jsonb)
  ) into v;
  return v;
end $$;

-- ───────────────────────────── Exposure ─────────────────────────────
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.is_shop_member(uuid, public.shop_role[]) to authenticated;
grant execute on function app.is_valid_timezone(text) to service_role;

revoke execute on function public.customer_save_push(uuid, int, text, text, text), public.customer_delete_push(uuid, int)
  from public, anon, authenticated;
grant execute on function public.customer_save_push(uuid, int, text, text, text), public.customer_delete_push(uuid, int)
  to service_role;
revoke execute on function public.ops_health() from public, anon, authenticated;
grant execute on function public.ops_health() to service_role;
