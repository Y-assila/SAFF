-- Per-barber queues (decision D-19): one line per barber, customers choose, owner closes the shop.
begin;
\ir _helpers.psql
select plan(73);

create function tests.svc3(p_sql text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  execute 'set local role service_role';
  execute p_sql into v;
  execute 'reset role';
  return v;
exception when others then
  execute 'reset role';
  raise;
end $$;
grant execute on function tests.svc3(text) to service_role;

-- join_queue as the join-queue Edge Function calls it (p_line null = no choice made).
create function tests.join3(p_phone text, p_line uuid default null, p_name text default 'Client') returns jsonb language sql as $$
  select tests.svc3(format('select public.join_queue(%L, %L, %L, %L, %L, %L, %L, %L)',
                           'lines-shop', p_name, p_phone, 'fr', true, 'consent-v1', gen_random_uuid(), p_line));
$$;
create function tests.ticket3(p_ticket uuid) returns jsonb language sql as $$
  select tests.svc3(format('select public.customer_get_ticket(%L, 1)', p_ticket));
$$;

select tests.create_shop('lines-shop') as shop \gset
select tests.create_user('owner@test.local') as owner \gset
select tests.create_user('hassan@test.local') as hassan \gset
select tests.create_user('karim@test.local') as karim \gset
select tests.create_user('noname@test.local') as noname \gset
select tests.create_user('outsider@test.local') as outsider \gset
update public.profiles set full_name = null where id = :'noname';
update public.profiles set full_name = 'Hassan' where id = :'hassan';
update public.profiles set full_name = 'Karim' where id = :'karim';
select tests.add_member(:'shop', :'owner', 'owner');
select tests.add_member(:'shop', :'hassan');
select tests.add_member(:'shop', :'karim');
select tests.add_member(:'shop', :'noname');

-- ── Opening lines ─────────────────────────────────────────────────────────────
select throws_ok(format('select tests.rpc_as(%L, %L)', :'noname', format('select public.start_queue(%L)', :'shop')),
  'P0001', 'display_name_required', 'a barber without a display name cannot open a queue');
select is((select count(*)::int from public.queue_sessions where shop_id = :'shop'), 0,
  '...and nothing was created');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'outsider', format('select public.start_queue(%L)', :'shop')),
  'P0001', 'not_authorized', 'a non-member cannot open a queue');

select public.public_get_shop('lines-shop') ->> 'status' as st0 \gset
select is(:'st0'::text, 'closed', 'before anyone opens, the shop is closed');

select tests.rpc_as(:'hassan', format('select public.start_queue(%L)', :'shop')) as h \gset
select is(:'h'::jsonb ->> 'result', 'started', 'the first barber starts the shop day');
select (:'h'::jsonb ->> 'session_id') as sess, (:'h'::jsonb ->> 'line_id') as line_h \gset
select is((select display_name from public.queue_lines where id = :'line_h'), 'Hassan', 'his line carries his display name');

select tests.rpc_as(:'karim', format('select public.start_queue(%L)', :'shop')) as k \gset
select is(:'k'::jsonb ->> 'result', 'already_started', 'the second barber joins the same shop day');
select is(:'k'::jsonb ->> 'session_id', :'sess', '...same session');
select (:'k'::jsonb ->> 'line_id') as line_k \gset
select isnt(:'line_k'::text, :'line_h'::text, '...with his own line');
select is(tests.rpc_as(:'hassan', format('select public.start_queue(%L)', :'shop')) ->> 'line_id', :'line_h',
  'opening again returns the same line (idempotent)');
select is((select count(*)::int from public.queue_lines where queue_session_id = :'sess'), 2, 'two lines, one per barber');

-- ── Public shop page ──────────────────────────────────────────────────────────
select public.public_get_shop('lines-shop') as pub \gset
select is(:'pub'::jsonb ->> 'status', 'open', 'the shop is open');
select is(jsonb_array_length(:'pub'::jsonb -> 'barbers'), 2, 'customers see both barbers');
select is((select string_agg(b ->> 'name', ',') from jsonb_array_elements(:'pub'::jsonb -> 'barbers') b), 'Hassan,Karim',
  'barbers are listed by display name, in opening order');
select is((select array_agg(distinct k) from jsonb_array_elements(:'pub'::jsonb -> 'barbers') b, jsonb_object_keys(b) k),
  array['line_id', 'name', 'waiting'], 'only line id, display name and waiting count are public (no account id or email)');

-- ── Joining ───────────────────────────────────────────────────────────────────
select throws_ok($$select tests.join3('+212661000001')$$, 'P0001', 'barber_required',
  'with two barbers open, the customer must choose one');
select throws_ok(format('select tests.join3(%L, %L)', '+212661000001', gen_random_uuid()), 'P0001', 'barber_unavailable',
  'an unknown line is refused');
select tests.join3('+212661000001', :'line_h', 'Amine') ->> 'ticket_id' as a1 \gset
select tests.join3('+212661000002', :'line_k', 'Badr') ->> 'ticket_id' as b1 \gset
select tests.join3('+212661000003', :'line_h', 'Chama') ->> 'ticket_id' as a2 \gset
select tests.join3('+212661000004', :'line_k', 'Driss') ->> 'ticket_id' as b2 \gset
select is((select line_id::text from public.tickets where id = :'a1'), :'line_h', 'the ticket belongs to the chosen barber');
select is((select string_agg(ticket_number::text, ',' order by ticket_number) from public.tickets where queue_session_id = :'sess'),
  '1,2,3,4', 'ticket numbers stay shop-wide and contiguous');
select is(tests.join3('+212661000001', :'line_k'), '{"result":"existing"}'::jsonb,
  'one active ticket per phone per shop, whichever barber');

select is((tests.ticket3(:'a2') ->> 'people_ahead')::int, 1, 'places count only the same barber''s customers (#3 behind #1, not #2)');
select is(tests.ticket3(:'a2') ->> 'barber_name', 'Hassan', 'the ticket shows the barber''s name');
select is((select (b ->> 'waiting')::int from jsonb_array_elements(public.public_get_shop('lines-shop') -> 'barbers') b
            where b ->> 'name' = 'Karim'), 2, 'the public page shows how many wait for each barber');

-- ── Serving in parallel ───────────────────────────────────────────────────────
select is(tests.rpc_as(:'hassan', format('select public.call_next_customer(%L)', :'sess')) ->> 'ticket_id', :'a1',
  'CALL NEXT takes the next customer of the caller''s own line');
select is(tests.rpc_as(:'karim', format('select public.call_next_customer(%L)', :'sess')) ->> 'ticket_id', :'b1',
  'another barber calls his own next customer at the same time');
select is(tests.rpc_as(:'hassan', format('select public.start_service(%L, %L, true)', :'sess', :'a1')) ->> 'result', 'started',
  'Hassan starts his customer');
select is(tests.rpc_as(:'karim', format('select public.start_service(%L, %L, true)', :'sess', :'b1')) ->> 'result', 'started',
  'Karim starts his customer: two customers in two chairs at once');
select is((select count(*)::int from public.tickets where queue_session_id = :'sess' and status = 'in_service'), 2,
  'two tickets in service in one shop day');
select is(tests.ticket3(:'a2') ->> 'now_serving_number', '1', '"now serving" is the customer''s own barber''s chair');

-- ── Who may act on which line ─────────────────────────────────────────────────
select throws_ok(format('select tests.rpc_as(%L, %L)', :'hassan', format('select public.complete_service(%L, %L)', :'sess', :'b1')),
  'P0001', 'not_authorized', 'a barber cannot act on another barber''s customer');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'hassan', format('select public.reveal_phone(%L)', :'b1')),
  'P0001', 'not_authorized', 'a barber cannot see another barber''s customer''s phone');
select is(tests.rpc_as(:'karim', format('select public.reveal_phone(%L)', :'b1')) ->> 'result', 'ok', 'the customer''s own barber can');
select is(tests.rpc_as(:'owner', format('select public.reveal_phone(%L)', :'b1')) ->> 'result', 'ok', 'an owner can (every line)');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'hassan', format('select public.call_next_customer(%L, %L)', :'sess', :'line_k')),
  'P0001', 'not_authorized', 'a barber cannot call for another barber''s line');
select is(tests.rpc_as(:'owner', format('select public.call_next_customer(%L, %L)', :'sess', :'line_k')) ->> 'ticket_id', :'b2',
  'an owner can call the next customer for any line');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'owner', format('select public.call_next_customer(%L)', :'sess')),
  'P0001', 'line_not_open', 'CALL NEXT without a line needs the caller''s own open line');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'karim', format('select public.call_next_customer(%L)', :'sess')),
  'P0001', 'called_slot_occupied', 'still one called customer per line');

-- ── Closing a line ────────────────────────────────────────────────────────────
select throws_ok(format('select tests.rpc_as(%L, %L)', :'hassan', format('select public.close_line(%L, %L)', :'sess', :'line_h')),
  'P0001', 'service_in_progress', 'a barber cannot close his line with a customer in the chair');
select tests.rpc_as(:'hassan', format('select public.complete_service(%L, %L)', :'sess', :'a1'));
select throws_ok(format('select tests.rpc_as(%L, %L)', :'hassan', format('select public.close_line(%L, %L)', :'sess', :'line_h')),
  'P0001', 'line_has_waiting', 'waiting customers must be moved first');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'hassan', format('select public.close_line(%L, %L, %L)', :'sess', :'line_h', :'line_h')),
  'P0001', 'invalid_move_target', 'cannot move customers to the line being closed');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'karim', format('select public.close_line(%L, %L, %L)', :'sess', :'line_h', :'line_k')),
  'P0001', 'not_authorized', 'a barber cannot close another barber''s line');
select tests.rpc_as(:'hassan', format('select public.close_line(%L, %L, %L)', :'sess', :'line_h', :'line_k')) as closed \gset
select is(:'closed'::jsonb, '{"result":"closed","moved_count":1}'::jsonb, 'closing moves his waiting customer to Karim');
select is((select line_id::text from public.tickets where id = :'a2'), :'line_k', 'the moved ticket now belongs to Karim');
select is((select ticket_number from public.tickets where id = :'a2'), 3, '...and keeps its number (so its place)');
select is(tests.ticket3(:'a2') ->> 'barber_name', 'Karim', 'the customer''s ticket shows the new barber');
select is((tests.ticket3(:'a2') ->> 'people_ahead')::int, 1, 'his place in Karim''s line is by number: only #2 (in the chair) is ahead of #3');
select is((select count(*)::int from public.queue_events where ticket_id = :'a2' and event_type = 'ticket_moved'), 1, 'the move is audited');
select is(tests.rpc_as(:'hassan', format('select public.close_line(%L, %L)', :'sess', :'line_h')) ->> 'result', 'already_closed',
  'closing twice is idempotent');
select is(jsonb_array_length(public.public_get_shop('lines-shop') -> 'barbers'), 1, 'a closed line disappears from the public page');
select throws_ok(format('select tests.join3(%L, %L)', '+212661000005', :'line_h'), 'P0001', 'barber_unavailable',
  'a customer cannot join a closed line (e.g. a stale page)');
select tests.join3('+212661000005') ->> 'ticket_id' as k3 \gset
select is((select line_id::text from public.tickets where id = :'k3'), :'line_k', 'with one barber open, no choice is needed');

-- ── Pausing a line ────────────────────────────────────────────────────────────
select is(tests.rpc_as(:'karim', format('select public.set_line_paused(%L, %L, true)', :'sess', :'line_k')) ->> 'result', 'paused',
  'a barber pauses his line');
select is(public.public_get_shop('lines-shop') ->> 'status', 'paused', 'no barber taking customers: the shop shows paused');
select throws_ok($$select tests.join3('+212661000006')$$, 'P0001', 'queue_paused', 'nobody can join a paused line');
select is(tests.rpc_as(:'karim', format('select public.set_line_paused(%L, %L, false)', :'sess', :'line_k')) ->> 'result', 'resumed',
  'and resumes it');

-- ── Moving one customer ───────────────────────────────────────────────────────
select tests.rpc_as(:'hassan', format('select public.start_queue(%L)', :'shop'));  -- Hassan is back
select is((select status::text from public.queue_lines where id = :'line_h'), 'open', 'a closed line can be opened again the same day');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'hassan', format('select public.move_ticket(%L, %L, %L)', :'sess', :'k3', :'line_h')),
  'P0001', 'not_authorized', 'a barber cannot take another barber''s customer');
select is(tests.rpc_as(:'karim', format('select public.move_ticket(%L, %L, %L)', :'sess', :'k3', :'line_h')) ->> 'result', 'moved',
  'a barber can hand one of his waiting customers to a colleague');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'karim', format('select public.move_ticket(%L, %L, %L)', :'sess', :'b1', :'line_h')),
  'P0001', 'invalid_transition', 'only a waiting customer can be moved');

-- ── Display name ──────────────────────────────────────────────────────────────
select throws_ok(format('select tests.rpc_as(%L, %L)', :'karim', $$select public.set_display_name('   ')$$),
  'P0001', 'invalid_name', 'a blank display name is refused');
select tests.rpc_as(:'karim', $$select public.set_display_name('Ma3allem Karim')$$);
select is((select display_name from public.queue_lines where id = :'line_k'), 'Ma3allem Karim', 'renaming updates today''s open line');
select is((select full_name from public.profiles where id = :'karim'), 'Ma3allem Karim', '...and the profile');

-- ── Closing the shop day: owner only ──────────────────────────────────────────
select throws_ok(format('select tests.rpc_as(%L, %L)', :'karim', format('select public.close_queue(%L)', :'sess')),
  'P0001', 'owner_only', 'a barber cannot close the shop');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'owner', format('select public.close_queue(%L)', :'sess')),
  'P0001', 'service_in_progress', 'the owner cannot close while a customer is in a chair');
select tests.rpc_as(:'karim', format('select public.complete_service(%L, %L)', :'sess', :'b1'));
select is(tests.rpc_as(:'owner', format('select public.close_queue(%L)', :'sess')) ->> 'result', 'closed', 'the owner closes the shop');
select is((select count(*)::int from public.queue_lines where queue_session_id = :'sess' and status <> 'closed'), 0,
  'closing the shop closes every line');
select is((select count(*)::int from public.tickets where queue_session_id = :'sess' and status in ('waiting', 'getting_ready', 'on_the_way', 'arrived')), 0,
  'and ends every waiting ticket');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'karim', format('select public.reopen_queue(%L)', :'sess')),
  'P0001', 'owner_only', 'a barber cannot reopen the shop');
select throws_ok(format('select tests.rpc_as(%L, %L)', :'karim', format('select public.start_queue(%L)', :'shop')),
  'P0001', 'queue_closed_today', 'after the owner closes, a barber cannot open a line today');
select is(tests.rpc_as(:'owner', format('select public.reopen_queue(%L)', :'sess')) ->> 'result', 'reopened', 'the owner reopens');
select is(public.public_get_shop('lines-shop') ->> 'status', 'closed', 'reopened, but no barber open yet: customers see closed');

-- ── Data access ───────────────────────────────────────────────────────────────
select tests.authenticate_as(:'outsider');
select is((select count(*)::int from public.queue_lines), 0, 'a non-member sees no lines');
select tests.as_postgres();
select throws_ok(format('select public.admin_set_display_name(%L, %L, %L)', :'owner', :'karim', 'X'),
  'P0001', 'not_authorized', 'only the SAFF team sets names through the console helper');

select * from finish();
rollback;
