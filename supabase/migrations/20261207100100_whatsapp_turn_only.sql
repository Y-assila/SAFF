-- SAFF · One WhatsApp message per customer (decision D-21).
-- Meta charges every template message (Morocco, utility). Joining no longer sends "ticket created": the
-- customer already has the ticket on screen. The paid message is the one that matters, "your turn is
-- coming", sent when the barber calls him. Still sent, because the customer cannot get them otherwise:
-- a re-sent link (lost ticket page, rate-limited) and "queue closed" when the shop closes with him waiting.
-- join_queue below is the D-19 version without the ticket_created notification; nothing else changes.

create or replace function public.join_queue(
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
  perform app.bump_session(v_qs.id);

  return jsonb_build_object('result', 'created', 'ticket_id', v_t.id, 'ticket_number', v_num,
                            'token_version', v_t.token_version);
end $$;
