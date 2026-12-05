-- SAFF · Per-barber ticket numbers (decision D-20, follows D-19).
-- With one shop-wide count, the first customer of a free barber could hold "009": confusing. Each barber's
-- line now has a letter and its own count, so customers see "S-001" for Simo and "A-001" for Assila.
-- tickets.ticket_number stays the shop-wide sequence: it still orders every line, keeps a moved customer's
-- place (join order) and stays unique per session. ticket_code is the label people see and hear.

alter table public.queue_lines
  add column code text check (code ~ '^[A-Z]$'),
  add column last_number int not null default 0 check (last_number >= 0),
  add constraint queue_lines_code_unique unique (queue_session_id, code);

alter table public.tickets
  add column ticket_code text check (ticket_code ~ '^[A-Z]-[0-9]{3,}$');

grant select (code) on public.queue_lines to authenticated;
grant select (ticket_code) on public.tickets to authenticated;

-- The barber's letter: the first Latin letter of his name, or the first free letter if that one is taken
-- in this shop day (or the name has no Latin letter, e.g. written in Arabic). Unique per session.
create function app.pick_line_code(p_session uuid, p_name text) returns text
language sql stable security definer set search_path = '' as $$
  with wanted as (
    select upper(left(regexp_replace(translate(coalesce(p_name, ''),
             'ÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑàâäáãéèêëíìîïóòôöõúùûüçñ', 'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'),
             '[^A-Za-z]', '', 'g'), 1)) as letter
  ), taken as (
    select code from public.queue_lines where queue_session_id = p_session and code is not null
  )
  select coalesce(
    (select letter from wanted where letter <> '' and letter not in (select code from taken)),
    (select chr(c) from generate_series(65, 90) c where chr(c) not in (select code from taken) order by c limit 1));
$$;

create function app.assign_line_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.code is null then
    new.code := app.pick_line_code(new.queue_session_id, new.display_name);
  end if;
  return new;
end $$;
create trigger queue_lines_code before insert on public.queue_lines
  for each row execute function app.assign_line_code();

-- Every new ticket on a line takes the line's next number. join_queue holds the session lock; the row
-- update below also serializes two joins on the same line.
create function app.assign_ticket_code() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_code text; v_n int;
begin
  if new.line_id is not null and new.ticket_code is null then
    update public.queue_lines set last_number = last_number + 1
     where id = new.line_id and code is not null
     returning code, last_number into v_code, v_n;
    if v_code is not null then
      new.ticket_code := v_code || '-' || lpad(v_n::text, 3, '0');
    end if;
  end if;
  return new;
end $$;
create trigger tickets_code before insert on public.tickets
  for each row execute function app.assign_ticket_code();

-- Backfill lines of today (letters, in opening order) and their tickets (in join order).
do $$
declare l record;
begin
  for l in select id, queue_session_id, display_name from public.queue_lines where code is null order by opened_at, id loop
    update public.queue_lines set code = app.pick_line_code(l.queue_session_id, l.display_name) where id = l.id;
  end loop;
  with numbered as (
    select t.id, ql.code, row_number() over (partition by t.line_id order by t.ticket_number) as n
      from public.tickets t join public.queue_lines ql on ql.id = t.line_id
     where ql.code is not null and t.anonymized_at is null
  )
  update public.tickets t set ticket_code = numbered.code || '-' || lpad(numbered.n::text, 3, '0')
    from numbered where numbered.id = t.id;
  update public.queue_lines ql set last_number = coalesce(
    (select count(*) from public.tickets t where t.line_id = ql.id and t.ticket_code like ql.code || '-%'), 0)
   where code is not null;
end $$;

-- §5.4 The ticket view shows the label, and "now serving" as a label too.
create or replace function public.customer_get_ticket(p_ticket_id uuid, p_token_version int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_t public.tickets; v_qs public.queue_sessions; v_shop public.shops; v_cfg public.shop_settings;
  v_ahead int := 0; v_ahead_queue int := 0; v_serving int; v_serving_code text; v_estimate jsonb := null; v_barber text;
begin
  v_t := app.customer_ticket(p_ticket_id, p_token_version, false);
  select * into v_qs from public.queue_sessions where id = v_t.queue_session_id;
  select * into v_shop from public.shops where id = v_t.shop_id;
  select * into v_cfg from public.shop_settings where shop_id = v_t.shop_id;
  select display_name into v_barber from public.queue_lines where id = v_t.line_id;

  select ticket_number, ticket_code into v_serving, v_serving_code from public.tickets
   where queue_session_id = v_qs.id and status = 'in_service'
     and coalesce(line_id, v_qs.id) = coalesce(v_t.line_id, v_qs.id)
   limit 1;

  if v_t.status in ('waiting', 'getting_ready', 'on_the_way', 'arrived', 'in_service') then
    select count(*) filter (where status in ('waiting', 'getting_ready', 'on_the_way', 'arrived', 'in_service')),
           count(*) filter (where status in ('waiting', 'getting_ready', 'on_the_way', 'arrived'))
      into v_ahead, v_ahead_queue
      from public.tickets
     where queue_session_id = v_qs.id and ticket_number < v_t.ticket_number
       and coalesce(line_id, v_qs.id) = coalesce(v_t.line_id, v_qs.id);
  end if;
  if v_t.status = 'waiting' then
    v_estimate := app.estimate_wait(v_qs.id, v_ahead_queue, v_t.line_id);
  end if;

  return jsonb_build_object(
    'ticket_number', v_t.ticket_number,
    'ticket_code', v_t.ticket_code,
    'customer_name', v_t.customer_name,
    'status', v_t.status,
    'people_ahead', v_ahead,
    'estimate', v_estimate,
    'now_serving_number', v_serving,
    'now_serving_code', v_serving_code,
    'barber_name', v_barber,
    'shop', jsonb_build_object('name', v_shop.name, 'address', v_shop.address,
                               'logo_url', v_shop.logo_url, 'timezone', v_shop.timezone),
    'queue_status', v_qs.status,
    'session_id', v_qs.id,
    'version', v_qs.version,
    'locale', v_t.locale,
    'called_at', v_t.called_at,
    'grace_period_minutes', v_cfg.grace_period_minutes);
end $$;

-- WhatsApp messages carry the label the customer sees on his ticket.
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
    select n.id, n.notification_type, n.dedupe_key, n.recipient_phone, n.template_name, n.template_language,
           n.attempts, t.id as ticket_id, t.ticket_number, t.ticket_code, t.token_version, t.status as ticket_status,
           t.anonymized_at, s.name as shop_name, ss.whatsapp_enabled, ss.grace_period_minutes
      from public.notifications n
      join public.tickets t on t.id = n.ticket_id
      join public.shops s on s.id = n.shop_id
      join public.shop_settings ss on ss.shop_id = n.shop_id
     where n.status = 'pending' and n.next_attempt_at <= now()
     order by n.next_attempt_at, n.created_at
     limit p_limit
     for update of n skip locked
  loop
    v_reason := case
      when not r.whatsapp_enabled then 'whatsapp_disabled'
      when r.anonymized_at is not null or r.recipient_phone is null then 'no_recipient'
      when r.notification_type = 'turn_approaching'
           and r.ticket_status not in ('getting_ready', 'on_the_way', 'arrived') then 'no_longer_called'
      when r.notification_type = 'link_resent' and r.dedupe_key like 'v%'
           and r.dedupe_key <> 'v' || r.token_version then 'link_superseded'
      else null end;

    if v_reason is not null then
      update public.notifications set status = 'suppressed', error_code = v_reason, locked_at = null where id = r.id;
      continue;
    end if;

    update public.notifications set status = 'sending', locked_at = now(), attempts = attempts + 1 where id = r.id;
    return next jsonb_build_object(
      'id', r.id, 'notification_type', r.notification_type, 'recipient_phone', r.recipient_phone,
      'template_name', r.template_name, 'template_language', r.template_language, 'attempt', r.attempts + 1,
      'ticket_id', r.ticket_id, 'ticket_number', r.ticket_number, 'ticket_code', r.ticket_code, 'token_version', r.token_version,
      'shop_name', r.shop_name, 'grace_period_minutes', r.grace_period_minutes);
  end loop;
end $$;
-- ───────────────────────────── Exposure ─────────────────────────────
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.is_shop_member(uuid, public.shop_role[]) to authenticated;
