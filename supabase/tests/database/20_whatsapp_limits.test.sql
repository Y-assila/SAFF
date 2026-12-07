-- Monthly WhatsApp limit per shop (decision D-22): Basic has none, Plus has 300 per paid barber, packs add more.
begin;
\ir _helpers.psql
select plan(32);

create function tests.auth_with(p_user uuid, p_aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function tests.auth_with(uuid, text) to authenticated;

-- Queues one WhatsApp message for a ticket, the way CALL NEXT does (a fresh dedupe key each time).
create function tests.wa(p_ticket uuid, p_key text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_key text := coalesce(p_key, gen_random_uuid()::text);
begin
  perform app.enqueue_notification((select t from public.tickets t where t.id = p_ticket),
                                   'turn_approaching', v_key, 'queue_turn_approaching');
  return (select coalesce(error_code, status::text) from public.notifications
           where ticket_id = p_ticket and notification_type = 'turn_approaching' and dedupe_key = v_key);
end $$;
create function tests.wa_many(p_ticket uuid, p_n int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  for i in 1..p_n loop perform tests.wa(p_ticket); end loop;
end $$;

select tests.create_user('admin@limits.test') as admin \gset
select tests.create_user('owner@limits.test') as owner \gset
select tests.create_user('barber@limits.test') as barber \gset
select tests.create_shop('limits-shop') as shop \gset
select tests.create_shop('other-shop') as other \gset
select tests.add_member(:'shop', :'owner', 'owner');
select tests.add_member(:'shop', :'barber');
insert into public.platform_admins (user_id) values (:'admin');
-- Known pricing for this test, whatever a local database holds (rolled back at the end).
select tests.auth_with(:'admin', 'aal2');
select public.admin_set_whatsapp_pricing(0.230, 300);
select tests.as_postgres();
select tests.open_session(:'shop') as sess \gset
select tests.add_ticket(:'sess', '+212600008001') as t1 \gset
select tests.open_session(:'other') as sess2 \gset
select tests.add_ticket(:'sess2', '+212600008002') as t2 \gset

-- ── Closed tables ──
select ok(not has_table_privilege('authenticated', 'public.shop_plans', 'select')
          and not has_table_privilege('authenticated', 'public.whatsapp_usage', 'update')
          and not has_table_privilege('authenticated', 'public.platform_settings', 'select')
          and not has_table_privilege('anon', 'public.whatsapp_usage', 'select'),
  'plans, usage and pricing are not readable or writable through the API');

-- ── New shops ──
select is((select plan from public.shop_plans where shop_id = :'shop'), 'plus', 'a new shop starts on Plus');
select ok((select trial_ends_at between now() + interval '29 days' and now() + interval '31 days'
             from public.shop_plans where shop_id = :'shop'), '...with a 30-day trial');
select is((app.whatsapp_month(:'shop') ->> 'limit')::int, 300, 'one paid barber: 300 messages a month');

-- ── Counting ──
select is(tests.wa(:'t1'), 'pending', 'a message within the limit is queued for sending');
select is((app.whatsapp_month(:'shop') ->> 'sent')::int, 1, '...and counted');
select is(tests.wa(:'t1', (select dedupe_key from public.notifications where ticket_id = :'t1' limit 1)), 'pending',
  'the same message queued twice (dedupe) ...');
select is((app.whatsapp_month(:'shop') ->> 'sent')::int, 1, '...counts once');

select tests.wa_many(:'t1', 299);
select is((app.whatsapp_month(:'shop') ->> 'sent')::int, 300, 'the 300th message still goes out');
select is(tests.wa(:'t1'), 'quota_reached', 'the 301st is held back');
select is((app.whatsapp_month(:'shop') ->> 'sent')::int, 300, '...and not counted');
select ok(not exists (select 1 from public.claim_notifications(100) c
                       where (c ->> 'id')::uuid in (select id from public.notifications where error_code = 'quota_reached')),
  'a held-back message never reaches the dispatcher');
select is((app.whatsapp_month(:'other') ->> 'sent')::int, 0, 'other shops have their own count');
select is(tests.wa(:'t2'), 'pending', '...and keep sending');

-- ── Packs and plans ──
select tests.auth_with(:'admin', 'aal2');
select is((public.admin_add_whatsapp_pack(:'shop', 100) ->> 'limit')::int, 400, 'a pack of 100 raises this month''s limit');
select tests.as_postgres();
select is(tests.wa(:'t1'), 'pending', 'so sending resumes');

select tests.auth_with(:'admin', 'aal2');
select is(public.admin_set_shop_plan(:'shop', 'plus', 2) ->> 'result', 'updated', 'the team sets two paid barbers');
select is((public.admin_get_shop(:'shop') -> 'whatsapp' ->> 'limit')::int, 700, '2 × 300 + the pack');
select is((public.admin_get_shop(:'shop') -> 'whatsapp' ->> 'cost_mad')::numeric, 69.23, 'the console shows the month''s cost (301 × 0.23 MAD)');
select throws_ok(format($$select public.admin_set_shop_plan(%L, 'gold', 1)$$, :'shop'), 'P0001', 'invalid_input', 'unknown plans are refused');
select throws_ok(format($$select public.admin_set_shop_plan(%L, 'plus', 0)$$, :'shop'), 'P0001', 'invalid_input', 'at least one barber');
select public.admin_set_shop_plan(:'other', 'basic', 1);
select tests.as_postgres();
select is(tests.wa(:'t2'), 'plan_basic', 'Basic sends no WhatsApp');

-- ── Pricing ──
select tests.auth_with(:'admin', 'aal2');
select public.admin_set_whatsapp_pricing(0.300, 250);
select is((public.admin_get_shop(:'shop') -> 'whatsapp' ->> 'limit')::int, 600, 'messages per barber change every shop''s limit (2 × 250 + 100)');
select is((public.admin_get_shop(:'shop') -> 'whatsapp' ->> 'cost_mad')::numeric, 90.30, '...and a new price changes the cost');
select throws_ok($$select public.admin_set_whatsapp_pricing(-1, 300)$$, 'P0001', 'invalid_input', 'a negative price is refused');
select tests.as_postgres();
select is((select count(*)::int from public.admin_audit_log
            where actor_id = :'admin' and action in ('plan_changed', 'whatsapp_pack_added', 'whatsapp_pricing_changed')), 5,
  'every plan, pack and pricing change is audited');

-- ── Who sees what ──
select tests.authenticate_as(:'owner');
select is((public.get_whatsapp_usage(:'shop') ->> 'sent')::int, 301, 'the owner sees this month''s messages');
select is((public.get_whatsapp_usage(:'shop') ->> 'held_back')::int, 1, '...and how many the limit held back');
select ok(not (public.get_whatsapp_usage(:'shop') ? 'cost_mad'), '...but never SAFF''s costs');
select tests.as_postgres();
select tests.authenticate_as(:'barber');
select throws_ok(format($$select public.get_whatsapp_usage(%L)$$, :'shop'), 'P0001', 'not_authorized', 'a barber cannot read the usage');
select tests.as_postgres();
select tests.auth_with(:'owner', 'aal2');
select throws_ok(format($$select public.admin_add_whatsapp_pack(%L, 100)$$, :'shop'), 'P0001', 'not_authorized', 'an owner cannot add messages');
select throws_ok($$select public.admin_set_whatsapp_pricing(0, 99999)$$, 'P0001', 'not_authorized', '...or change pricing');
select tests.as_postgres();

select * from finish();
rollback;
