-- Security hardening from the Claude Security scan of 1 Dec 2026 (findings F1, F3, F5, F9, F11).
-- Same signatures and grants as before: CREATE OR REPLACE keeps every existing GRANT/REVOKE.

-- F1 (revoked links stay revoked), F3 (capacity checked before the duplicate-phone check) and
-- F11 (per-shop cap on created tickets).
create or replace function public.join_queue(
  p_shop_slug text, p_name text, p_phone_e164 text, p_locale text,
  p_consent boolean, p_consent_text_version text, p_client_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_shop public.shops; v_cfg public.shop_settings; v_qs public.queue_sessions;
  v_t public.tickets; v_active int; v_num int;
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
    -- A replay only re-issues the token it first gave out, and only shortly after: once a barber
    -- has revoked the link (token_version bumped) or the retry window has passed, the submitter
    -- gets the same answer as a duplicate join, with no token (scan finding F1).
    if v_t.token_version <> 1 or v_t.created_at < now() - interval '10 minutes' then
      return jsonb_build_object('result', 'existing');
    end if;
    return jsonb_build_object('result', 'created', 'replayed', true, 'ticket_id', v_t.id,
                              'ticket_number', v_t.ticket_number, 'token_version', v_t.token_version);
  end if;

  if v_qs.status = 'paused' then raise exception 'queue_paused' using errcode = 'P0001'; end if;

  -- Capacity first: a full queue answers the same whether or not the phone is in it, so
  -- 'queue_full' cannot be used to learn that a number is absent (scan finding F3).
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

  -- Per-shop cap (RPC-SPEC Q-9: 120 per 10 minutes), counted on tickets actually created, so failed,
  -- duplicate or bogus attempts cannot use it up and lock real customers out (scan finding F11).
  if (select count(*) from public.tickets
       where shop_id = v_shop.id and created_at > now() - interval '10 minutes') >= 120 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  update public.queue_sessions set last_ticket_number = last_ticket_number + 1
   where id = v_qs.id returning last_ticket_number into v_num;

  insert into public.tickets (shop_id, queue_session_id, ticket_number, customer_name, customer_phone, locale,
                              client_request_id, whatsapp_consent, consent_at, consent_text_version)
  values (v_shop.id, v_qs.id, v_num, btrim(p_name), p_phone_e164, p_locale,
          p_client_request_id, true, now(), p_consent_text_version)
  returning * into v_t;

  perform app.log_event(v_shop.id, v_qs.id, v_t.id, 'customer', null, 'ticket_joined', null, 'waiting', null,
                        jsonb_build_object('ticket_number', v_num));
  perform app.enqueue_notification(v_t, 'ticket_created', '', 'queue_ticket_created');
  perform app.bump_session(v_qs.id);

  return jsonb_build_object('result', 'created', 'ticket_id', v_t.id, 'ticket_number', v_num,
                            'token_version', v_t.token_version);
end $$;

-- F9: the 30-per-hour reveal cap is serialized per barber.
create or replace function public.reveal_phone(p_ticket_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_t public.tickets; v_ended timestamptz;
begin
  select * into v_t from public.tickets where id = p_ticket_id;
  if not found or not app.is_shop_member(v_t.shop_id) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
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

-- F5: link re-sends are throttled per ticket and per barber.
create or replace function public.reissue_ticket_link(p_session_id uuid, p_ticket_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_qs public.queue_sessions; v_t public.tickets;
begin
  v_qs := app.lock_member_session(p_session_id);
  v_t := app.get_session_ticket(v_qs.id, p_ticket_id);
  if v_t.status not in ('waiting', 'getting_ready', 'on_the_way', 'arrived', 'in_service') then
    raise exception 'invalid_transition' using errcode = 'P0001', detail = v_t.status::text || ' (inactive)';
  end if;
  -- Each re-send is a paid WhatsApp message to the customer: at most one per ticket every
  -- 2 minutes, and 20 per barber per hour (scan finding F5). The session lock above serializes
  -- calls for this queue; the advisory lock covers one barber working several sessions.
  perform pg_advisory_xact_lock(hashtextextended('reissue_link:' || auth.uid()::text, 0));
  if exists (select 1 from public.queue_events
              where ticket_id = v_t.id and event_type = 'link_reissued'
                and created_at > now() - interval '2 minutes')
     or (select count(*) from public.queue_events
          where actor_user_id = auth.uid() and event_type = 'link_reissued'
            and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  update public.tickets set token_version = token_version + 1 where id = v_t.id returning * into v_t;
  perform app.log_event(v_qs.shop_id, v_qs.id, v_t.id, 'barber', auth.uid(), 'link_reissued', null, null, null,
                        jsonb_build_object('token_version', v_t.token_version));
  perform app.enqueue_notification(v_t, 'link_resent', 'v' || v_t.token_version, 'queue_ticket_created');
  perform app.bump_session(v_qs.id);
  return jsonb_build_object('result', 'reissued');
end $$;
