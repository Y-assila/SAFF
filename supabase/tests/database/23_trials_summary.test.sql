-- Trials in the console and the owner's monthly summary (decision D-25).
begin;
\ir _helpers.psql
select plan(25);

create function tests.auth_with(p_user uuid, p_aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function tests.auth_with(uuid, text) to authenticated;

-- A finished shop day on a given date; its default line is renamed (a barber without an account).
create function tests.past_day(p_shop uuid, p_date date, p_line_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid := tests.open_session(p_shop, p_date);
begin
  update public.queue_lines set display_name = p_line_name where queue_session_id = v;
  update public.queue_sessions set status = 'finished', closed_at = now() where id = v;
  return v;
end $$;

-- A served customer who waited p_wait minutes from joining to the start of the haircut.
create function tests.served(p_sess uuid, p_wait int, p_line uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid := tests.add_ticket(p_sess, '+2126' || lpad((floor(random() * 1e8))::bigint::text, 8, '0'), 'Karim', p_line);
begin
  perform tests.set_status(v, 'getting_ready');
  perform tests.set_status(v, 'arrived');
  perform tests.set_status(v, 'in_service');
  perform tests.set_status(v, 'completed');
  update public.tickets set joined_at = now() - interval '1 day',
                            service_started_at = now() - interval '1 day' + make_interval(mins => p_wait)
   where id = v;
end $$;

-- A ticket that ended without a haircut.
create function tests.unserved(p_sess uuid, p_status public.ticket_status) returns void
language sql security definer set search_path = '' as $$
  select tests.set_status(tests.add_ticket(p_sess, '+2127' || lpad((floor(random() * 1e8))::bigint::text, 8, '0'), 'Karim'), p_status);
$$;

create function tests.trial_row(p_shop uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select x from jsonb_array_elements(app.trials()) x where (x ->> 'shop_id')::uuid = p_shop;
$$;

select tests.create_user('admin@summary.test') as admin \gset
select tests.create_user('owner@summary.test') as owner \gset
select tests.create_user('simo@summary.test') as simo \gset
select tests.create_user('other-owner@summary.test') as other_owner \gset
update public.profiles set full_name = 'Simo' where id = :'simo';
insert into public.platform_admins (user_id) values (:'admin');
select tests.create_shop('summary-shop') as shop \gset
select tests.add_member(:'shop', :'owner', 'owner');
select tests.add_member(:'shop', :'simo');
select tests.create_shop('other-summary') as other \gset
select tests.add_member(:'other', :'other_owner', 'owner');

-- ── Trials ──
select ok((app.billing(:'shop') ->> 'on_trial')::boolean, 'a new shop is on trial');
select ok((tests.trial_row(:'shop') ->> 'days_left')::int between 29 and 31, '...listed with its 30 days');
select is(tests.trial_row(:'shop') ->> 'owner_email', 'owner@summary.test', '...and its owner to call');

select tests.open_session(:'shop', app.shop_today(:'shop')) as today \gset
select tests.served(:'today', 10);
select tests.served(:'today', 12);
select is((tests.trial_row(:'shop') ->> 'served_7d')::int, 2, 'the list shows customers served in the last 7 days');
select is((tests.trial_row(:'shop') ->> 'days_open_7d')::int, 1, '...and the days it opened');

select tests.auth_with(:'admin', 'aal2');
select ok((select (x ->> 'on_trial')::boolean from jsonb_array_elements(public.admin_list_shops()) x
            where (x ->> 'id')::uuid = :'shop'), 'the shops list says it is on trial');
select ok(exists (select 1 from jsonb_array_elements(public.admin_overview() -> 'trials') x
                   where (x ->> 'shop_id')::uuid = :'shop'), 'the console overview lists the trials');
select public.admin_record_payment(:'other', 1, 149, 'cash');
select tests.as_postgres();
select ok(not (app.billing(:'other') ->> 'on_trial')::boolean, 'a recorded payment ends the trial');
select is(tests.trial_row(:'other'), null, '...and the shop leaves the list');
update public.shops set is_active = false where id = :'shop';
select is(tests.trial_row(:'shop'), null, 'suspended shops are not listed');
update public.shops set is_active = true where id = :'shop';

update public.queue_sessions set status = 'finished', closed_at = now() where id = :'today'; -- one live day per shop

-- ── Monthly summary: last month, and the month before for comparison ──
select (app.shop_month(:'shop') - interval '1 month')::date as last_month \gset
select (app.shop_month(:'shop') - interval '2 months')::date as prev_month \gset
select tests.past_day(:'shop', :'last_month', 'Ali') as d1 \gset
insert into public.queue_lines (shop_id, queue_session_id, barber_id, display_name)
values (:'shop', :'d1', :'simo', 'S.') returning id as simo_line \gset
select id as ali_line from public.queue_lines where queue_session_id = :'d1' and barber_id is null \gset
select tests.served(:'d1', 10, :'simo_line');
select tests.served(:'d1', 20, :'simo_line');
select tests.served(:'d1', 30, :'simo_line');
select tests.served(:'d1', 40, :'ali_line');
select tests.unserved(:'d1', 'skipped');
select tests.unserved(:'d1', 'expired');
select tests.unserved(:'d1', 'cancelled');
select tests.past_day(:'shop', (:'last_month'::date + 1), 'Ali') as d2 \gset
select tests.served(:'d2', 1000); -- served, but its 16 h "wait" is a data error: left out of the average
select tests.past_day(:'shop', :'prev_month', 'Ali') as p1 \gset
select tests.served(:'p1', 5);
select tests.served(:'p1', 15);
insert into public.whatsapp_usage (shop_id, month, sent) values (:'shop', :'last_month', 12);

select tests.authenticate_as(:'owner');
select public.get_month_summary(:'shop', :'last_month'::date + 10) as s \gset
select tests.as_postgres();
select is((:'s'::jsonb ->> 'month')::date, :'last_month'::date, 'any day picks its month');
select is((:'s'::jsonb ->> 'served')::int, 5, 'customers served');
select is((:'s'::jsonb ->> 'avg_wait_min')::int, 25, 'average wait, implausible waits left out');
select is((:'s'::jsonb ->> 'no_show')::int, 2, 'skipped and expired count as no-shows');
select is((:'s'::jsonb ->> 'cancelled')::int, 1, 'cancelled');
select is((:'s'::jsonb ->> 'days_open')::int, 2, 'days open');
select is((:'s'::jsonb ->> 'whatsapp_sent')::int, 12, 'WhatsApp messages of the month');
select is(:'s'::jsonb -> 'barbers',
  '[{"name": "Simo", "served": 3, "avg_wait_min": 20}, {"name": "Ali", "served": 2, "avg_wait_min": 40}]'::jsonb,
  'per barber, by account name or line name, busiest first');
select is(:'s'::jsonb -> 'previous' ->> 'served', '2', 'the month before, for comparison');
select is(:'s'::jsonb -> 'previous' ->> 'avg_wait_min', '10', '...with its average wait');
select ok(:'s'::text not like '%Karim%' and :'s'::text not like '%+212%', 'no customer names or phone numbers');

-- ── Who and which months ──
select app.shop_month(:'shop') as this_month \gset
select tests.authenticate_as(:'owner');
select is((public.get_month_summary(:'shop') ->> 'month')::date, :'this_month'::date, 'the default is this month');
select throws_ok(format($$select public.get_month_summary(%L, %L)$$, :'shop', (:'this_month'::date + interval '1 month')::date),
  'P0001', 'invalid_input', 'not the future');
select tests.as_postgres();
select tests.authenticate_as(:'simo');
select throws_ok(format($$select public.get_month_summary(%L)$$, :'shop'), 'P0001', 'not_authorized', 'a barber cannot read it');
select tests.as_postgres();
select tests.authenticate_as(:'other_owner');
select throws_ok(format($$select public.get_month_summary(%L)$$, :'shop'), 'P0001', 'not_authorized', 'nor another shop''s owner');
select tests.as_postgres();

select * from finish();
rollback;
