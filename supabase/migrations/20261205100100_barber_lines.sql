-- SAFF · per-barber queues (decision D-19, 5 Dec 2026).
--
-- One shop day (queue_session) now holds one LINE per barber who opened his queue. Customers pick a
-- barber when two or more lines are open (same shop, same QR code); ticket numbers stay shop-wide,
-- places and wait times are counted per line. Rules:
--   * start_queue opens the caller's own line (and the shop day if needed). Only open lines take
--     new customers; a paused line keeps serving its waiting customers but takes no new ones.
--   * a barber closes his own line once nobody is called or in his chair; waiting customers must be
--     moved to another open line first (one call, they keep their number).
--   * only an OWNER closes or reopens the whole shop day; closing it closes every line.
--   * a barber acts on his own line's tickets; an owner can act on every line.
-- Tickets without a line (before this migration) keep the old shop-wide behaviour.

create type public.line_status as enum ('open', 'paused', 'closed');

create table public.queue_lines (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  queue_session_id uuid not null,
  barber_id uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 40),  -- snapshot shown to customers
  status public.line_status not null default 'open',
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (queue_session_id, shop_id) references public.queue_sessions (id, shop_id),
  unique (queue_session_id, barber_id),
  unique (id, queue_session_id),                -- target of the tickets composite FK
  check ((status = 'closed') = (closed_at is not null))
);
create index queue_lines_session_idx on public.queue_lines (queue_session_id);

alter table public.tickets add column line_id uuid;
alter table public.tickets add constraint tickets_line_fk
  foreign key (line_id, queue_session_id) references public.queue_lines (id, queue_session_id);
create index tickets_line_order on public.tickets (line_id, ticket_number)
  where status in ('waiting', 'getting_ready', 'on_the_way', 'arrived', 'in_service');

-- One customer in the chair and one called customer PER LINE (per session for legacy tickets).
drop index public.tickets_one_in_service;
drop index public.tickets_one_called_slot;
create unique index tickets_one_in_service on public.tickets ((coalesce(line_id, queue_session_id)))
  where status = 'in_service';
create unique index tickets_one_called_slot on public.tickets ((coalesce(line_id, queue_session_id)))
  where status in ('getting_ready', 'on_the_way', 'arrived');

-- Privileges: members read their shop's lines; nobody writes except through the RPCs.
alter table public.queue_lines enable row level security;
revoke all on public.queue_lines from anon, authenticated;
grant select on public.queue_lines to authenticated;
create policy lines_select on public.queue_lines for select to authenticated
  using ((select app.is_shop_member(shop_id)));
grant select (line_id) on public.tickets to authenticated;

-- ───────────────────────────── Helpers (private) ─────────────────────────────

-- The name customers see: the barber's profile name (set by the SAFF team or by the barber).
create function app.display_name_of(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select left(nullif(btrim(full_name), ''), 40) from public.profiles where id = p_user;
$$;

create function app.get_session_line(p_session uuid, p_line uuid) returns public.queue_lines
language plpgsql security definer set search_path = '' as $$
declare v_l public.queue_lines;
begin
  select * into v_l from public.queue_lines where id = p_line and queue_session_id = p_session;
  if not found then
    raise exception 'line_not_found' using errcode = 'P0001';
  end if;
  return v_l;
end $$;

-- A barber acts on his own line; an owner on every line. Legacy tickets (no line): any member.
create function app.assert_line_access(p_shop uuid, p_line uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_line is null or app.is_shop_member(p_shop, array['owner']::public.shop_role[]) then
    return;
  end if;
  if not exists (select 1 from public.queue_lines where id = p_line and barber_id = (select auth.uid())) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
end $$;

-- Opens (or reopens / resumes) the caller's line in a session the caller already holds locked.
create function app.open_caller_line(p_session uuid, p_shop uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_name text := app.display_name_of(auth.uid()); v_l public.queue_lines;
begin
  if v_name is null then
    raise exception 'display_name_required' using errcode = 'P0001';
  end if;
  select * into v_l from public.queue_lines where queue_session_id = p_session and barber_id = auth.uid();
  if not found then
    insert into public.queue_lines (shop_id, queue_session_id, barber_id, display_name)
    values (p_shop, p_session, auth.uid(), v_name) returning * into v_l;
    perform app.log_event(p_shop, p_session, null, 'barber', auth.uid(), 'line_opened', null, 'open', null,
                          jsonb_build_object('line_id', v_l.id));
  elsif v_l.status <> 'open' then
    update public.queue_lines set status = 'open', closed_at = null, display_name = v_name where id = v_l.id;
    perform app.log_event(p_shop, p_session, null, 'barber', auth.uid(), 'line_opened', v_l.status::text, 'open', null,
                          jsonb_build_object('line_id', v_l.id));
  end if;
  return v_l.id;
end $$;

-- Every ticket RPC re-reads its ticket through this helper: it now also checks line access.
create or replace function app.get_session_ticket(p_session uuid, p_ticket uuid) returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare v_t public.tickets;
begin
  select * into v_t from public.tickets where id = p_ticket and queue_session_id = p_session;
  if not found then
    raise exception 'ticket_not_found' using errcode = 'P0001';
  end if;
  perform app.assert_line_access(v_t.shop_id, v_t.line_id);
  return v_t;
end $$;

-- Closing the shop day closes every line (owner close, or the 04:00 job for a forgotten day).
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
    perform app.enqueue_notification(t, 'queue_closed', '', 'queue_closed');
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

-- Wait estimate for one line (in-service remaining time of that line). Replaces the 2-argument version.
drop function app.estimate_wait(uuid, int);
create function app.estimate_wait(p_session uuid, p_ahead int, p_line uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_qs public.queue_sessions;
  v_avg numeric;
  v_remaining numeric := 0;
  v_started timestamptz;
  v_total numeric;
begin
  select * into v_qs from public.queue_sessions where id = p_session;
  if not found or v_qs.status <> 'open' then
    return jsonb_build_object('available', false);  -- paused or not live: "currently unavailable"
  end if;

  select avg(extract(epoch from d) / 60) into v_avg from (
    select completed_at - service_started_at as d from public.tickets
     where shop_id = v_qs.shop_id and status = 'completed'
       and coalesce(status_reason, '') <> 'auto_closed'
       and service_started_at is not null
       and completed_at > now() - interval '30 days'
       and completed_at - service_started_at between interval '3 minutes' and interval '120 minutes'
     order by completed_at desc limit 30) s;
  if v_avg is null then
    select default_service_minutes into v_avg from public.shop_settings where shop_id = v_qs.shop_id;
  end if;

  select service_started_at into v_started from public.tickets
   where queue_session_id = p_session and status = 'in_service'
     and coalesce(line_id, p_session) = coalesce(p_line, p_session)
   limit 1;
  if v_started is not null then
    v_remaining := greatest(0, v_avg - extract(epoch from now() - v_started) / 60);
  end if;

  v_total := greatest(0, coalesce(p_ahead, 0)) * v_avg + v_remaining;
  return jsonb_build_object('available', true, 'minutes', (round(v_total / 5) * 5)::int);
end $$;

-- ───────────────────────────── Lifecycle ─────────────────────────────

-- §3.1 now opens the caller's own line (and the shop day if nobody has yet).
create or replace function public.start_queue(p_shop_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date;
  v_live public.queue_sessions;
  v_id uuid;
  v_line uuid;
begin
  if p_shop_id is null or not app.is_shop_member(p_shop_id) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  -- Customers see this name: required before anything is created.
  if app.display_name_of(auth.uid()) is null then
    raise exception 'display_name_required' using errcode = 'P0001';
  end if;
  -- No session row may exist yet: serialize starts on the shop row.
  perform 1 from public.shops where id = p_shop_id and is_active for update;
  if not found then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;

  v_today := app.shop_today(p_shop_id);

  select * into v_live from public.queue_sessions
   where shop_id = p_shop_id and status in ('open', 'paused') for update;
  if found then
    if v_live.queue_date = v_today then
      v_line := app.open_caller_line(v_live.id, p_shop_id);
      perform app.bump_session(v_live.id);
      return jsonb_build_object('result', 'already_started', 'session_id', v_live.id, 'line_id', v_line);
    end if;
    perform app.finish_session(v_live.id, 'system', null); -- stale session from an earlier day
  end if;

  if exists (select 1 from public.queue_sessions where shop_id = p_shop_id and queue_date = v_today) then
    raise exception 'queue_closed_today' using errcode = 'P0001', hint = 'reopen_queue';
  end if;

  insert into public.queue_sessions (shop_id, queue_date, status, started_by)
  values (p_shop_id, v_today, 'open', auth.uid())
  returning id into v_id;
  perform app.log_event(p_shop_id, v_id, null, 'barber', auth.uid(), 'queue_started', null, 'open', null);
  v_line := app.open_caller_line(v_id, p_shop_id);
  perform app.bump_session(v_id);
  return jsonb_build_object('result', 'started', 'session_id', v_id, 'line_id', v_line);
end $$;

-- §3.3 Only an owner closes the shop day (every line closes with it).
create or replace function public.close_queue(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_qs public.queue_sessions; v_count int;
begin
  v_qs := app.lock_member_session(p_session_id);
  if not app.is_shop_member(v_qs.shop_id, array['owner']::public.shop_role[]) then
    raise exception 'owner_only' using errcode = 'P0001';
  end if;
  if v_qs.status = 'finished' then return jsonb_build_object('result', 'already_closed'); end if;
  if exists (select 1 from public.tickets where queue_session_id = v_qs.id and status = 'in_service') then
    raise exception 'service_in_progress' using errcode = 'P0001';
  end if;
  v_count := app.finish_session(v_qs.id, 'barber', auth.uid());
  return jsonb_build_object('result', 'closed', 'expired_count', v_count);
end $$;

-- §3.5 Only an owner reopens; lines stay closed until each barber opens his own again.
create or replace function public.reopen_queue(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_qs public.queue_sessions;
begin
  v_qs := app.lock_member_session(p_session_id);
  if not app.is_shop_member(v_qs.shop_id, array['owner']::public.shop_role[]) then
    raise exception 'owner_only' using errcode = 'P0001';
  end if;
  if v_qs.status <> 'finished' or v_qs.queue_date <> app.shop_today(v_qs.shop_id) then
    raise exception 'reopen_not_allowed' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.queue_sessions
             where shop_id = v_qs.shop_id and status in ('open', 'paused') and id <> v_qs.id) then
    raise exception 'queue_already_started' using errcode = 'P0001';
  end if;
  update public.queue_sessions set status = 'open', closed_at = null, closed_by = null where id = v_qs.id;
  -- Expired tickets stay expired (terminal); numbering continues; no notification (approved Q-2).
  perform app.log_event(v_qs.shop_id, v_qs.id, null, 'barber', auth.uid(), 'queue_reopened', 'finished', 'open', null,
                        jsonb_build_object('closed_at_was', v_qs.closed_at));
  perform app.bump_session(v_qs.id);
  return jsonb_build_object('result', 'reopened');
end $$;

-- A line stops (paused) or starts again (open) taking new customers. Its waiting customers stay.
create function public.set_line_paused(p_session_id uuid, p_line_id uuid, p_paused boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_qs public.queue_sessions; v_l public.queue_lines; v_to public.line_status;
begin
  v_qs := app.lock_member_session(p_session_id);
  if v_qs.status = 'finished' then raise exception 'queue_finished' using errcode = 'P0001'; end if;
  v_l := app.get_session_line(v_qs.id, p_line_id);
  perform app.assert_line_access(v_qs.shop_id, v_l.id);
  if v_l.status = 'closed' then raise exception 'line_not_open' using errcode = 'P0001'; end if;
  v_to := case when coalesce(p_paused, false) then 'paused' else 'open' end;
  if v_l.status = v_to then
    return jsonb_build_object('result', case when v_to = 'paused' then 'already_paused' else 'already_open' end);
  end if;
  update public.queue_lines set status = v_to where id = v_l.id;
  perform app.log_event(v_qs.shop_id, v_qs.id, null, 'barber', auth.uid(),
                        case when v_to = 'paused' then 'line_paused' else 'line_resumed' end,
                        v_l.status::text, v_to::text, null, jsonb_build_object('line_id', v_l.id));
  perform app.bump_session(v_qs.id);
  return jsonb_build_object('result', case when v_to = 'paused' then 'paused' else 'resumed' end);
end $$;

-- A barber (or an owner) closes a line. Nobody may be called or in the chair; waiting customers
-- move to p_move_to_line_id (an open line) and keep their ticket number, so they keep their place.
create function public.close_line(p_session_id uuid, p_line_id uuid, p_move_to_line_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_qs public.queue_sessions; v_l public.queue_lines; v_to public.queue_lines; t public.tickets; v_moved int := 0;
begin
  v_qs := app.lock_member_session(p_session_id);
  if v_qs.status = 'finished' then raise exception 'queue_finished' using errcode = 'P0001'; end if;
  v_l := app.get_session_line(v_qs.id, p_line_id);
  perform app.assert_line_access(v_qs.shop_id, v_l.id);
  if v_l.status = 'closed' then return jsonb_build_object('result', 'already_closed'); end if;
  if exists (select 1 from public.tickets where line_id = v_l.id and status = 'in_service') then
    raise exception 'service_in_progress' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.tickets where line_id = v_l.id and status in ('getting_ready', 'on_the_way', 'arrived')) then
    raise exception 'called_slot_occupied' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.tickets where line_id = v_l.id and status = 'waiting') then
    if p_move_to_line_id is null then
      raise exception 'line_has_waiting' using errcode = 'P0001';
    end if;
    v_to := app.get_session_line(v_qs.id, p_move_to_line_id);
    if v_to.id = v_l.id or v_to.status <> 'open' then
      raise exception 'invalid_move_target' using errcode = 'P0001';
    end if;
    for t in select * from public.tickets where line_id = v_l.id and status = 'waiting' order by ticket_number loop
      update public.tickets set line_id = v_to.id where id = t.id;
      perform app.log_event(v_qs.shop_id, v_qs.id, t.id, 'barber', auth.uid(), 'ticket_moved', null, null, 'line_closed',
                            jsonb_build_object('from_line', v_l.id, 'to_line', v_to.id));
      v_moved := v_moved + 1;
    end loop;
  end if;

  update public.queue_lines set status = 'closed', closed_at = now() where id = v_l.id;
  perform app.log_event(v_qs.shop_id, v_qs.id, null, 'barber', auth.uid(), 'line_closed', v_l.status::text, 'closed', null,
                        jsonb_build_object('line_id', v_l.id, 'moved_count', v_moved));
  perform app.bump_session(v_qs.id);
  return jsonb_build_object('result', 'closed', 'moved_count', v_moved);
end $$;

-- Moves one waiting customer to another open line (he keeps his number, so his place).
create function public.move_ticket(p_session_id uuid, p_ticket_id uuid, p_to_line_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_qs public.queue_sessions; v_t public.tickets; v_to public.queue_lines;
begin
  v_qs := app.lock_member_session(p_session_id);
  if v_qs.status = 'finished' then raise exception 'queue_finished' using errcode = 'P0001'; end if;
  v_t := app.get_session_ticket(v_qs.id, p_ticket_id);   -- includes the line access check
  v_to := app.get_session_line(v_qs.id, p_to_line_id);
  if v_t.line_id = v_to.id then return jsonb_build_object('result', 'already_there'); end if;
  if v_t.status <> 'waiting' then
    raise exception 'invalid_transition' using errcode = 'P0001', detail = v_t.status::text || ' (move)';
  end if;
  if v_to.status <> 'open' then raise exception 'invalid_move_target' using errcode = 'P0001'; end if;
  update public.tickets set line_id = v_to.id where id = v_t.id;
  perform app.log_event(v_qs.shop_id, v_qs.id, v_t.id, 'barber', auth.uid(), 'ticket_moved', null, null, null,
                        jsonb_build_object('from_line', v_t.line_id, 'to_line', v_to.id));
  perform app.bump_session(v_qs.id);
  return jsonb_build_object('result', 'moved');
end $$;

-- The name customers see, set by the barber himself. Also renames his open line for today.
create function public.set_display_name(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_name text := btrim(coalesce(p_name, '')); r record;
begin
  if auth.uid() is null then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  if char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  update public.profiles set full_name = v_name where id = auth.uid();
  for r in select l.id, l.queue_session_id from public.queue_lines l
            where l.barber_id = auth.uid() and l.status <> 'closed' loop
    update public.queue_lines set display_name = v_name where id = r.id;
    perform app.bump_session(r.queue_session_id);
  end loop;
  return jsonb_build_object('result', 'updated');
end $$;

-- ───────────────────────────── Ticket RPCs that change ─────────────────────────────

-- §4.1 CALL NEXT takes the next waiting customer of ONE line (default: the caller's own).
drop function public.call_next_customer(uuid);
create function public.call_next_customer(p_session_id uuid, p_line_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_qs public.queue_sessions; v_l public.queue_lines; v_t public.tickets;
begin
  v_qs := app.lock_member_session(p_session_id);
  if v_qs.status = 'finished' then raise exception 'queue_finished' using errcode = 'P0001'; end if;

  if p_line_id is null then
    select * into v_l from public.queue_lines where queue_session_id = v_qs.id and barber_id = auth.uid();
    if not found then raise exception 'line_not_open' using errcode = 'P0001'; end if;
  else
    v_l := app.get_session_line(v_qs.id, p_line_id);
    perform app.assert_line_access(v_qs.shop_id, v_l.id);
  end if;
  if v_l.status = 'closed' then raise exception 'line_not_open' using errcode = 'P0001'; end if;

  if exists (select 1 from public.tickets where line_id = v_l.id
             and status in ('getting_ready', 'on_the_way', 'arrived')) then
    raise exception 'called_slot_occupied' using errcode = 'P0001';
  end if;

  select * into v_t from public.tickets
   where line_id = v_l.id and status = 'waiting'
   order by ticket_number limit 1;
  if not found then raise exception 'no_waiting_customers' using errcode = 'P0001'; end if;

  perform app.assert_transition('waiting', 'getting_ready', 'barber');
  perform app.apply_status(v_t.id, 'getting_ready');
  perform app.log_event(v_qs.shop_id, v_qs.id, v_t.id, 'barber', auth.uid(), 'ticket_called', 'waiting', 'getting_ready', null,
                        jsonb_build_object('line_id', v_l.id));
  perform app.enqueue_notification(v_t, 'turn_approaching', 'called', 'queue_turn_approaching');
  perform app.bump_session(v_qs.id);
  return jsonb_build_object('result', 'called', 'ticket_id', v_t.id, 'ticket_number', v_t.ticket_number, 'line_id', v_l.id);
end $$;

-- §4.4 One customer in the chair per line.
create or replace function public.start_service(p_session_id uuid, p_ticket_id uuid, p_skip_arrival boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_qs public.queue_sessions; v_t public.tickets;
begin
  v_qs := app.lock_member_session(p_session_id);
  v_t := app.get_session_ticket(v_qs.id, p_ticket_id);
  if v_t.status = 'in_service' then return jsonb_build_object('result', 'already_in_service'); end if;
  if exists (select 1 from public.tickets where queue_session_id = v_qs.id and status = 'in_service'
             and coalesce(line_id, v_qs.id) = coalesce(v_t.line_id, v_qs.id)) then
    raise exception 'service_in_progress' using errcode = 'P0001';
  end if;
  -- Without the flag only arrived customers start; the flag adds getting_ready/on_the_way (TD issue 2).
  -- A waiting ticket can never start: there is no waiting -> in_service transition (FIFO).
  if v_t.status <> 'arrived' and not (coalesce(p_skip_arrival, false) and v_t.status in ('getting_ready', 'on_the_way')) then
    raise exception 'invalid_transition' using errcode = 'P0001', detail = v_t.status::text || ' -> in_service';
  end if;
  perform app.assert_transition(v_t.status, 'in_service', 'barber');
  perform app.apply_status(v_t.id, 'in_service');
  perform app.log_event(v_qs.shop_id, v_qs.id, v_t.id, 'barber', auth.uid(), 'service_started', v_t.status::text, 'in_service', null,
                        jsonb_build_object('skip_arrival', v_t.status <> 'arrived'));
  perform app.bump_session(v_qs.id);
  return jsonb_build_object('result', 'started', 'ticket_id', v_t.id);
end $$;

-- §4.8 Phone reveal: the ticket's own barber, or an owner (fewer people see each number).
create or replace function public.reveal_phone(p_ticket_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_t public.tickets; v_ended timestamptz;
begin
  select * into v_t from public.tickets where id = p_ticket_id;
  if not found or not app.is_shop_member(v_t.shop_id) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  perform app.assert_line_access(v_t.shop_id, v_t.line_id);
  v_ended := coalesce(v_t.completed_at, v_t.skipped_at, v_t.cancelled_at, v_t.expired_at);
  if v_t.anonymized_at is not null or v_t.customer_phone is null
     or (v_ended is not null and v_ended < now() - interval '24 hours') then
    return jsonb_build_object('result', 'unavailable');
  end if;
  -- One reveal at a time per barber, so parallel calls cannot all read the same count (scan finding F9).
  perform pg_advisory_xact_lock(hashtextextended('reveal_phone:' || auth.uid()::text, 0));
  if (select count(*) from public.queue_events
       where actor_user_id = auth.uid() and event_type = 'phone_revealed'
         and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- Audited before disclosure (same transaction).
  perform app.log_event(v_t.shop_id, v_t.queue_session_id, v_t.id, 'barber', auth.uid(), 'phone_revealed', null, null, null);
  return jsonb_build_object('result', 'ok', 'phone', v_t.customer_phone);
end $$;

-- ───────────────────────────── Customer side ─────────────────────────────

-- §5.1 join_queue takes the chosen barber's line. With exactly one open line it is chosen
-- automatically; with two or more the customer must choose (barber_required).
drop function public.join_queue(text, text, text, text, boolean, text, uuid);
create function public.join_queue(
  p_shop_slug text, p_name text, p_phone_e164 text, p_locale text,
  p_consent boolean, p_consent_text_version text, p_client_request_id uuid, p_line_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_shop public.shops; v_cfg public.shop_settings; v_qs public.queue_sessions; v_l public.queue_lines;
  v_t public.tickets; v_active int; v_num int; v_open int;
begin
  if p_consent is not true then raise exception 'consent_required' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 or p_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if p_phone_e164 is null or p_phone_e164 !~ '^[+][1-9][0-9]{7,14}$' then
    raise exception 'invalid_phone' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_consent_text_version, '')) not between 1 and 40 then
    raise exception 'consent_required' using errcode = 'P0001';
  end if;
  if p_client_request_id is null then raise exception 'invalid_request' using errcode = 'P0001'; end if;
  if p_locale is null or p_locale not in ('fr', 'ar', 'en') then p_locale := 'fr'; end if;

  select * into v_shop from public.shops where slug = lower(p_shop_slug) and is_active;
  if not found then raise exception 'shop_not_found' using errcode = 'P0001'; end if;
  select * into v_cfg from public.shop_settings where shop_id = v_shop.id;

  -- THE LOCK: all joins and transitions of this queue are serialized here
  select * into v_qs from public.queue_sessions
   where shop_id = v_shop.id and status in ('open', 'paused') for update;
  if not found then raise exception 'queue_closed' using errcode = 'P0001'; end if;

  -- idempotent replay of the same submission (checked before 'paused' so a retry still succeeds)
  select * into v_t from public.tickets
   where queue_session_id = v_qs.id and client_request_id = p_client_request_id;
  if found then
    -- Scan finding F1: only the first token, and only shortly after.
    if v_t.token_version <> 1 or v_t.created_at < now() - interval '10 minutes' then
      return jsonb_build_object('result', 'existing');
    end if;
    return jsonb_build_object('result', 'created', 'replayed', true, 'ticket_id', v_t.id,
                              'ticket_number', v_t.ticket_number, 'token_version', v_t.token_version);
  end if;

  if v_qs.status = 'paused' then raise exception 'queue_paused' using errcode = 'P0001'; end if;

  -- The barber's line: the chosen one (must be taking customers), or the only open one.
  if p_line_id is not null then
    select * into v_l from public.queue_lines where id = p_line_id and queue_session_id = v_qs.id;
    if not found or v_l.status <> 'open' then
      raise exception 'barber_unavailable' using errcode = 'P0001';
    end if;
  else
    select count(*) into v_open from public.queue_lines where queue_session_id = v_qs.id and status = 'open';
    if v_open = 0 then
      if exists (select 1 from public.queue_lines where queue_session_id = v_qs.id and status = 'paused') then
        raise exception 'queue_paused' using errcode = 'P0001';
      end if;
      raise exception 'queue_closed' using errcode = 'P0001';
    elsif v_open > 1 then
      raise exception 'barber_required' using errcode = 'P0001';
    end if;
    select * into v_l from public.queue_lines where queue_session_id = v_qs.id and status = 'open';
  end if;

  -- Capacity first: a full queue answers the same whether or not the phone is in it (scan finding F3).
  select count(*) into v_active from public.tickets
   where queue_session_id = v_qs.id and status in ('waiting', 'getting_ready', 'on_the_way', 'arrived', 'in_service');
  if v_active >= v_cfg.max_active_tickets then raise exception 'queue_full' using errcode = 'P0001'; end if;

  -- duplicate active ticket for this phone at this shop: resend the link at most once per 10 minutes
  select * into v_t from public.tickets
   where shop_id = v_shop.id and customer_phone = p_phone_e164
     and status in ('waiting', 'getting_ready', 'on_the_way', 'arrived', 'in_service');
  if found then
    perform app.enqueue_notification(v_t, 'link_resent', floor(extract(epoch from now()) / 600)::text, 'queue_ticket_created');
    return jsonb_build_object('result', 'existing'); -- no id, number or name (TD §7, approved Q-10)
  end if;

  -- Per-shop cap (scan finding F11), counted on tickets actually created.
  if (select count(*) from public.tickets
       where shop_id = v_shop.id and created_at > now() - interval '10 minutes') >= 120 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  update public.queue_sessions set last_ticket_number = last_ticket_number + 1
   where id = v_qs.id returning last_ticket_number into v_num;

  insert into public.tickets (shop_id, queue_session_id, line_id, ticket_number, customer_name, customer_phone, locale,
                              client_request_id, whatsapp_consent, consent_at, consent_text_version)
  values (v_shop.id, v_qs.id, v_l.id, v_num, btrim(p_name), p_phone_e164, p_locale,
          p_client_request_id, true, now(), p_consent_text_version)
  returning * into v_t;

  perform app.log_event(v_shop.id, v_qs.id, v_t.id, 'customer', null, 'ticket_joined', null, 'waiting', null,
                        jsonb_build_object('ticket_number', v_num, 'line_id', v_l.id));
  perform app.enqueue_notification(v_t, 'ticket_created', '', 'queue_ticket_created');
  perform app.bump_session(v_qs.id);

  return jsonb_build_object('result', 'created', 'ticket_id', v_t.id, 'ticket_number', v_num,
                            'token_version', v_t.token_version);
end $$;

-- §5.4 Places, "now serving" and the estimate are those of the customer's own barber.
create or replace function public.customer_get_ticket(p_ticket_id uuid, p_token_version int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_t public.tickets; v_qs public.queue_sessions; v_shop public.shops; v_cfg public.shop_settings;
  v_ahead int := 0; v_ahead_queue int := 0; v_serving int; v_estimate jsonb := null; v_barber text;
begin
  v_t := app.customer_ticket(p_ticket_id, p_token_version, false);
  select * into v_qs from public.queue_sessions where id = v_t.queue_session_id;
  select * into v_shop from public.shops where id = v_t.shop_id;
  select * into v_cfg from public.shop_settings where shop_id = v_t.shop_id;
  select display_name into v_barber from public.queue_lines where id = v_t.line_id;

  select ticket_number into v_serving from public.tickets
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
  -- An estimate is only meaningful while still waiting; called/in-service customers are "now".
  if v_t.status = 'waiting' then
    v_estimate := app.estimate_wait(v_qs.id, v_ahead_queue, v_t.line_id);
  end if;

  return jsonb_build_object(
    'ticket_number', v_t.ticket_number,
    'customer_name', v_t.customer_name,
    'status', v_t.status,
    'people_ahead', v_ahead,
    'estimate', v_estimate,
    'now_serving_number', v_serving,
    'barber_name', v_barber,
    'shop', jsonb_build_object('name', v_shop.name, 'address', v_shop.address,
                               'logo_url', v_shop.logo_url, 'timezone', v_shop.timezone),
    'queue_status', v_qs.status,
    'session_id', v_qs.id,
    'version', v_qs.version,
    'locale', v_t.locale,
    'called_at', v_t.called_at,
    'grace_period_minutes', v_cfg.grace_period_minutes);  -- approved Q-6 (arrival countdown)
end $$;

-- §6.1 Public shop info: the barbers taking customers now (display name and how many wait for each).
create or replace function public.public_get_shop(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_shop public.shops; v_qs public.queue_sessions; v_count int := 0; v_barbers jsonb := '[]'::jsonb; v_status text := 'closed';
begin
  select * into v_shop from public.shops where slug = lower(p_slug) and is_active;
  if not found then return jsonb_build_object('result', 'not_found'); end if;

  select * into v_qs from public.queue_sessions where shop_id = v_shop.id and status in ('open', 'paused');
  if found then
    -- approved Q-7: exact count of waiting + called, displayed as "about N"
    select count(*) into v_count from public.tickets
     where queue_session_id = v_qs.id and status in ('waiting', 'getting_ready', 'on_the_way', 'arrived');
    select coalesce(jsonb_agg(jsonb_build_object(
             'line_id', l.id, 'name', l.display_name,
             'waiting', (select count(*) from public.tickets t
                          where t.line_id = l.id and t.status in ('waiting', 'getting_ready', 'on_the_way', 'arrived')))
             order by l.opened_at, l.display_name, l.id), '[]'::jsonb)
      into v_barbers
      from public.queue_lines l where l.queue_session_id = v_qs.id and l.status = 'open';
    v_status := case
      when v_qs.status = 'paused' then 'paused'
      when jsonb_array_length(v_barbers) > 0 then 'open'
      when exists (select 1 from public.queue_lines where queue_session_id = v_qs.id and status = 'paused') then 'paused'
      else 'closed' end;
    if v_status <> 'open' then v_barbers := '[]'::jsonb; end if;
  end if;

  return jsonb_build_object(
    'result', 'ok',
    'name', v_shop.name, 'logo_url', v_shop.logo_url, 'address', v_shop.address,
    'default_locale', v_shop.default_locale,
    'status', v_status,
    'waiting_count', v_count,
    'barbers', v_barbers,
    'session_id', v_qs.id,
    'version', v_qs.version);
end $$;

-- §6.2 Dashboard stats: the "a new customer waits about N min" line is for one line
-- (default: the caller's own; without a line, the whole shop as before).
drop function public.get_queue_stats(uuid);
create function public.get_queue_stats(p_session_id uuid, p_line_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_qs public.queue_sessions; v_counts jsonb; v_queue int; v_line uuid := p_line_id;
begin
  select * into v_qs from public.queue_sessions where id = p_session_id;
  if not found or not app.is_shop_member(v_qs.shop_id) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_line is null then
    select id into v_line from public.queue_lines where queue_session_id = v_qs.id and barber_id = auth.uid();
  elsif not exists (select 1 from public.queue_lines where id = v_line and queue_session_id = v_qs.id) then
    raise exception 'line_not_found' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) into v_counts
    from (select status, count(*) n from public.tickets where queue_session_id = v_qs.id group by status) s;
  select count(*) into v_queue from public.tickets
   where queue_session_id = v_qs.id and status in ('waiting', 'getting_ready', 'on_the_way', 'arrived')
     and (v_line is null or line_id = v_line);
  return jsonb_build_object('status', v_qs.status, 'counts', v_counts,
                            'next_join_estimate', app.estimate_wait(v_qs.id, v_queue, v_line));
end $$;

-- ───────────────────────────── SAFF console ─────────────────────────────

-- The name shown to customers, set when the team creates a barber account (service role only).
create function public.admin_set_display_name(p_actor uuid, p_user_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  if p_actor is null or not exists (select 1 from public.platform_admins where user_id = p_actor) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  update public.profiles set full_name = v_name where id = p_user_id;
  if not found then raise exception 'user_not_found' using errcode = 'P0001'; end if;
  perform app.audit(p_actor, 'display_name_set', null, p_user_id, jsonb_build_object('name', v_name));
  return jsonb_build_object('result', 'updated');
end $$;

-- Members now show their display name in the console.
create or replace function public.admin_get_shop(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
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
  return v;
end $$;

-- ───────────────────────────── Live days at deploy time ─────────────────────────────
-- A shop day already open keeps working: its active tickets go to one line for the barber who
-- started it (or the first owner), named after his profile, or "SAFF" when he has no name yet.
do $$
declare r record; v_barber uuid; v_line uuid;
begin
  for r in select * from public.queue_sessions where status in ('open', 'paused') loop
    v_barber := coalesce(r.started_by, (select user_id from public.shop_members
                                         where shop_id = r.shop_id order by (role = 'owner') desc, created_at limit 1));
    if v_barber is null then continue; end if;
    insert into public.queue_lines (shop_id, queue_session_id, barber_id, display_name)
    values (r.shop_id, r.id, v_barber, coalesce(app.display_name_of(v_barber), 'SAFF'))
    returning id into v_line;
    update public.tickets set line_id = v_line
     where queue_session_id = r.id and status in ('waiting', 'getting_ready', 'on_the_way', 'arrived', 'in_service');
  end loop;
end $$;

-- ───────────────────────────── Exposure ─────────────────────────────
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.is_shop_member(uuid, public.shop_role[]) to authenticated;

revoke execute on function public.set_line_paused(uuid, uuid, boolean), public.close_line(uuid, uuid, uuid),
  public.move_ticket(uuid, uuid, uuid), public.set_display_name(text),
  public.call_next_customer(uuid, uuid), public.get_queue_stats(uuid, uuid) from public, anon;
grant execute on function public.set_line_paused(uuid, uuid, boolean), public.close_line(uuid, uuid, uuid),
  public.move_ticket(uuid, uuid, uuid), public.set_display_name(text),
  public.call_next_customer(uuid, uuid), public.get_queue_stats(uuid, uuid) to authenticated;

revoke execute on function public.join_queue(text, text, text, text, boolean, text, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.join_queue(text, text, text, text, boolean, text, uuid, uuid) to service_role;

revoke execute on function public.admin_set_display_name(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_display_name(uuid, uuid, text) to service_role;
