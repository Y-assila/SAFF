-- Billing by hand (decision D-23): paid-until date, recorded payments, reminder, grace, WhatsApp off when unpaid.
begin;
\ir _helpers.psql
select plan(27);

create function tests.auth_with(p_user uuid, p_aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function tests.auth_with(uuid, text) to authenticated;

create function tests.paid_until(p_shop uuid, p_days_from_today int) returns void
language sql security definer set search_path = '' as $$
  update public.shop_plans set paid_until = app.shop_today(p_shop) + p_days_from_today where shop_id = p_shop;
$$;
create function tests.wa(p_ticket uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_key text := gen_random_uuid()::text;
begin
  perform app.enqueue_notification((select t from public.tickets t where t.id = p_ticket),
                                   'turn_approaching', v_key, 'queue_turn_approaching');
  return (select coalesce(error_code, status::text) from public.notifications
           where ticket_id = p_ticket and dedupe_key = v_key);
end $$;

select tests.create_user('admin@billing.test') as admin \gset
select tests.create_user('owner@billing.test') as owner \gset
select tests.create_user('barber@billing.test') as barber \gset
select tests.create_shop('billing-shop') as shop \gset
select tests.add_member(:'shop', :'owner', 'owner');
select tests.add_member(:'shop', :'barber');
insert into public.platform_admins (user_id) values (:'admin');
select tests.auth_with(:'admin', 'aal2');
select public.admin_set_whatsapp_pricing(0.230, 300);
select tests.as_postgres();
select tests.open_session(:'shop') as sess \gset
select tests.add_ticket(:'sess', '+212600008101') as t1 \gset

select ok(not has_table_privilege('authenticated', 'public.payments', 'select')
          and not has_table_privilege('service_role', 'public.payments', 'insert'),
  'payments are closed to every API role');

-- ── A new shop ──
select is((app.billing(:'shop') ->> 'days_left')::int between 29 and 31, true, 'a new shop is paid for 30 days (the trial)');
select is(app.billing_status(:'shop'), 'paid', '...and is "paid"');

-- ── Status from the date ──
select tests.paid_until(:'shop', 5);
select is(app.billing_status(:'shop'), 'ending', '5 days left: the owner is reminded');
select tests.paid_until(:'shop', 6);
select is(app.billing_status(:'shop'), 'paid', '6 days left: no reminder yet');
select tests.paid_until(:'shop', -1);
select is(app.billing_status(:'shop'), 'grace', 'ended yesterday: grace');
select is(tests.wa(:'t1'), 'pending', 'WhatsApp still works during the grace');
select tests.paid_until(:'shop', -7);
select is(app.billing_status(:'shop'), 'grace', 'ended 7 days ago: still grace');
select tests.paid_until(:'shop', -8);
select is(app.billing_status(:'shop'), 'lapsed', 'ended 8 days ago: lapsed');
select is(tests.wa(:'t1'), 'unpaid', 'no WhatsApp once lapsed, recorded as unpaid');
select is((app.whatsapp_month(:'shop') ->> 'unpaid')::boolean, true, 'the month shows the shop as unpaid');
select is((select status from public.queue_sessions where id = :'sess')::text, 'open', 'the queue itself keeps working');

-- ── Recording a payment ──
select tests.auth_with(:'admin', 'aal2');
select public.admin_record_payment(:'shop', 1, 149, 'cash') as p1 \gset
select tests.as_postgres();
select is(:'p1'::jsonb ->> 'status', 'paid', 'a payment brings a lapsed shop back at once');
select is((:'p1'::jsonb ->> 'paid_until')::date, (app.shop_today(:'shop') - 1 + interval '1 month')::date,
  'a late payment counts from today (one month)');
select is(tests.wa(:'t1'), 'pending', 'WhatsApp works again');

select tests.paid_until(:'shop', 10);
select tests.auth_with(:'admin', 'aal2');
select public.admin_record_payment(:'shop', 12, 1490, 'transfer') as p2 \gset
select tests.as_postgres();
select is((:'p2'::jsonb ->> 'paid_until')::date, (app.shop_today(:'shop') + 10 + interval '12 months')::date,
  'an early payment extends from the current end (yearly)');
select is((select count(*)::int from public.payments where shop_id = :'shop'), 2, 'each payment is kept');
select is((select paid_until_before from public.payments where shop_id = :'shop' and months = 12),
  app.shop_today(:'shop') + 10, '...with the date before and after');
select is((select count(*)::int from public.admin_audit_log where actor_id = :'admin' and action = 'payment_recorded'), 2,
  'payments are audited');

select tests.auth_with(:'admin', 'aal2');
select throws_ok(format($$select public.admin_record_payment(%L, 0, 149, 'cash')$$, :'shop'), 'P0001', 'invalid_input', 'at least one month');
select throws_ok(format($$select public.admin_record_payment(%L, 1, -5, 'cash')$$, :'shop'), 'P0001', 'invalid_input', 'no negative amounts');
select throws_ok(format($$select public.admin_record_payment(%L, 1, 149, 'crypto')$$, :'shop'), 'P0001', 'invalid_input', 'known methods only');
select is(jsonb_array_length(public.admin_get_shop(:'shop') -> 'payments'), 2, 'the console lists the payments');
select tests.as_postgres();

-- ── Who sees what ──
select tests.authenticate_as(:'owner');
select is(public.get_subscription(:'shop') ->> 'status', 'paid', 'the owner sees his subscription');
select tests.as_postgres();
select tests.authenticate_as(:'barber');
select throws_ok(format($$select public.get_subscription(%L)$$, :'shop'), 'P0001', 'not_authorized', 'a barber does not');
select tests.as_postgres();
select tests.auth_with(:'owner', 'aal2');
select throws_ok(format($$select public.admin_record_payment(%L, 12, 0, 'cash')$$, :'shop'), 'P0001', 'not_authorized',
  'an owner cannot record a payment');
select tests.as_postgres();

-- ── Basic shops are unaffected by billing ──
select tests.auth_with(:'admin', 'aal2');
select public.admin_set_shop_plan(:'shop', 'basic', 1);
select tests.as_postgres();
select tests.paid_until(:'shop', -30);
select is(tests.wa(:'t1'), 'plan_basic', 'a Basic shop is told Basic, not unpaid');

select * from finish();
rollback;
