-- Free web push for "your turn" (decision D-26): replaces the WhatsApp message when it can be
-- delivered; WhatsApp goes out at once when it cannot. Pushes never count against the monthly limit.
begin;
\ir _helpers.psql
select plan(29);

create function tests.wa_or_push(p_ticket uuid, p_type public.notification_type default 'turn_approaching',
  p_key text default 'called') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.enqueue_notification((select t from public.tickets t where t.id = p_ticket), p_type, p_key,
    case p_type when 'turn_approaching' then 'queue_turn_approaching' else 'queue_ticket_created' end);
end $$;

create function tests.rows(p_ticket uuid) returns text
language sql security definer set search_path = '' as $$
  select coalesce(string_agg(channel || ':' || status::text || coalesce(':' || error_code, ''), ' ' order by created_at, channel), '')
    from public.notifications where ticket_id = p_ticket;
$$;

create function tests.push_row(p_ticket uuid) returns uuid
language sql security definer set search_path = '' as $$
  select id from public.notifications where ticket_id = p_ticket and channel = 'push';
$$;

-- Claims due rows and returns the one for this ticket (others go to 'sending' too; rolled back at the end).
create function tests.claim(p_ticket uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select c from public.claim_notifications(100) c where (c ->> 'ticket_id')::uuid = p_ticket;
$$;

create function tests.sent(p_shop uuid) returns int
language sql security definer set search_path = '' as $$
  select (app.whatsapp_month(p_shop) ->> 'sent')::int;
$$;

\set p256dh 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'
\set auth 'tBHItJI5svbpez7KI4CCXg'
\set endpoint 'https://fcm.googleapis.com/fcm/send/e2e-push-1'

select tests.create_shop('push-shop') as shop \gset
select tests.create_shop('push-basic') as basic \gset
select tests.open_session(:'shop') as sess \gset
select tests.open_session(:'basic') as sess_b \gset
select tests.add_ticket(:'sess', '+212666000001') as t1 \gset
select tests.add_ticket(:'sess', '+212666000002') as t2 \gset
select tests.add_ticket(:'sess', '+212666000003') as t3 \gset
select tests.add_ticket(:'sess', '+212666000004') as t4 \gset
select tests.add_ticket(:'sess', '+212666000005') as t5 \gset
select tests.add_ticket(:'sess_b', '+212666000006') as tb \gset
update public.shop_plans set plan = 'basic' where shop_id = :'basic';

-- ── Turning it on ──
select ok(not has_table_privilege('authenticated', 'public.push_subscriptions', 'select')
          and not has_table_privilege('anon', 'public.push_subscriptions', 'insert')
          and not has_table_privilege('service_role', 'public.push_subscriptions', 'select'),
  'subscriptions are not readable or writable through the API');
select ok(has_function_privilege('service_role', 'public.customer_save_push(uuid, int, text, text, text)', 'execute')
          and not has_function_privilege('authenticated', 'public.customer_save_push(uuid, int, text, text, text)', 'execute')
          and not has_function_privilege('anon', 'public.customer_delete_push(uuid, int)', 'execute'),
  'only the ticket function (after token verification) saves or deletes one');
select throws_ok(format($$select public.customer_save_push(%L, 2, %L, %L, %L)$$, :'t1', :'endpoint', :'p256dh', :'auth'),
  'P0001', 'not_found', 'a revoked ticket link cannot turn it on');
select throws_ok(format($$select public.customer_save_push(%L, 1, %L, 'short', %L)$$, :'t1', :'endpoint', :'auth'),
  '23514', null, 'malformed browser keys are refused');
select throws_ok(format($$select public.customer_save_push(%L, 1, 'file:///etc/passwd', %L, %L)$$, :'t1', :'p256dh', :'auth'),
  '23514', null, 'only web addresses are stored as endpoints');
select is(public.customer_save_push(:'t1', 1, :'endpoint', :'p256dh', :'auth') ->> 'result', 'push_on', 'a waiting customer turns it on');
select is(public.customer_save_push(:'t1', 1, :'endpoint' || 'b', :'p256dh', :'auth') ->> 'result', 'push_on', '...and again from a new browser');
select is((select endpoint from public.push_subscriptions where ticket_id = :'t1'), :'endpoint' || 'b', '...which replaces the old one');

-- ── Called: a push instead of WhatsApp ──
select tests.set_status(:'t1', 'getting_ready');
select tests.wa_or_push(:'t1');
select is(tests.rows(:'t1'), 'push:pending', 'CALL NEXT queues a push, no WhatsApp message');
select is(tests.sent(:'shop'), 0, '...and nothing counts against the monthly limit');
select tests.claim(:'t1') as c1 \gset
select is(:'c1'::jsonb ->> 'channel', 'push', 'the dispatcher gets the push');
select is(:'c1'::jsonb ->> 'endpoint', :'endpoint' || 'b', '...with the subscription');
select ok(:'c1'::jsonb ? 'locale' and not (:'c1'::jsonb ? 'recipient_phone' and :'c1'::jsonb ->> 'recipient_phone' is not null),
  '...its language, and no phone number');
select ok(public.mark_notification_sent(tests.push_row(:'t1'), 'push:' || tests.push_row(:'t1')), 'a delivered push is settled');
select is(tests.rows(:'t1'), 'push:sent', '...and no WhatsApp follows');
select tests.set_status(:'t1', 'skipped'); -- one called customer per shop day

-- ── The push fails: WhatsApp right away ──
select public.customer_save_push(:'t2', 1, :'endpoint', :'p256dh', :'auth');
select tests.set_status(:'t2', 'getting_ready');
select tests.wa_or_push(:'t2');
select tests.claim(:'t2');
select is(public.mark_notification_failed(tests.push_row(:'t2'), 'push_gone', 'HTTP 410', true), 'failed',
  'a push is never retried');
select is(tests.rows(:'t2'), 'push:failed:push_gone whatsapp:pending', 'the WhatsApp message is queued instead');
select is((select count(*)::int from public.push_subscriptions where ticket_id = :'t2'), 0, 'a subscription that is gone is deleted');
select is(tests.sent(:'shop'), 1, 'the WhatsApp message counts as usual');
select tests.set_status(:'t2', 'skipped');

select public.customer_save_push(:'t3', 1, :'endpoint', :'p256dh', :'auth');
select tests.set_status(:'t3', 'getting_ready');
select tests.wa_or_push(:'t3');
select tests.claim(:'t3');
select public.mark_notification_failed(tests.push_row(:'t3'), 'push_failed', 'HTTP 500', true);
select ok(tests.rows(:'t3') like 'push:failed:push_failed whatsapp:%' and exists (select 1 from public.push_subscriptions where ticket_id = :'t3'),
  'a push service error also falls back, and keeps the subscription');
select tests.set_status(:'t3', 'skipped');

-- ── Turned off before the push went out ──
select public.customer_save_push(:'t4', 1, :'endpoint', :'p256dh', :'auth');
select tests.set_status(:'t4', 'getting_ready');
select tests.wa_or_push(:'t4');
select is(public.customer_delete_push(:'t4', 1) ->> 'result', 'push_off', 'the customer turns it off');
select is(tests.claim(:'t4'), null, 'the dispatcher drops the push...');
select is(tests.rows(:'t4'), 'push:suppressed:no_subscription whatsapp:pending', '...and queues the WhatsApp message instead');
select is(tests.claim(:'t4') ->> 'channel', 'whatsapp', '...which it sends on its next pass (it loops until nothing is due)');
select tests.set_status(:'t4', 'skipped');

-- ── Other cases ──
select public.customer_save_push(:'t5', 1, :'endpoint', :'p256dh', :'auth');
select tests.wa_or_push(:'t5', 'link_resent', 'v1');
select is(tests.rows(:'t5'), 'whatsapp:pending', 'a re-sent link still goes by WhatsApp (it carries the link)');

select public.customer_save_push(:'tb', 1, :'endpoint', :'p256dh', :'auth');
select tests.set_status(:'tb', 'getting_ready');
select tests.wa_or_push(:'tb');
select is(tests.rows(:'tb'), 'push:pending', 'a Basic shop''s customers get the push too');

select tests.set_status(:'t5', 'cancelled');
select throws_ok(format($$select public.customer_save_push(%L, 1, %L, %L, %L)$$, :'t5', :'endpoint', :'p256dh', :'auth'),
  'P0001', 'invalid_transition', 'an ended ticket cannot turn it on');
select app.job_prune_push();
select is((select count(*)::int from public.push_subscriptions where ticket_id = :'t5'), 0, 'the hourly job deletes subscriptions of ended tickets');

select ok((public.ops_health() -> 'outbox' ->> 'push_sent_24h')::int >= 1, 'operations health counts pushes on their own');

select * from finish();
rollback;
