-- Per-barber ticket numbers (decision D-20): a letter per barber and his own count ("S-001", "A-001").
begin;
\ir _helpers.psql
select plan(27);

create function tests.svc4(p_sql text) returns jsonb language plpgsql as $$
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
grant execute on function tests.svc4(text) to service_role;
create function tests.join4(p_phone text, p_line uuid) returns jsonb language sql as $$
  select tests.svc4(format('select public.join_queue(%L, %L, %L, %L, %L, %L, %L, %L)',
                           'codes-shop', 'Client', p_phone, 'fr', true, 'consent-v1', gen_random_uuid(), p_line));
$$;
create function tests.code_of(p_ticket uuid) returns text language sql as $$
  select ticket_code from public.tickets where id = p_ticket;
$$;

select tests.create_shop('codes-shop') as shop \gset
update public.shop_settings set whatsapp_enabled = true where shop_id = :'shop';
select tests.create_user('simo@test.local') as simo \gset
select tests.create_user('assila@test.local') as assila \gset
select tests.create_user('samir@test.local') as samir \gset
select tests.create_user('arabic@test.local') as arabic \gset
select tests.create_user('elias@test.local') as elias \gset
select tests.create_user('outsider@test.local') as outsider \gset
update public.profiles set full_name = 'Simo' where id = :'simo';
update public.profiles set full_name = 'assila' where id = :'assila';
update public.profiles set full_name = 'Samir' where id = :'samir';
update public.profiles set full_name = 'سمير' where id = :'arabic';
update public.profiles set full_name = 'Élias' where id = :'elias';
select tests.add_member(:'shop', :'simo', 'owner');
select tests.add_member(:'shop', :'assila');
select tests.add_member(:'shop', :'samir');
select tests.add_member(:'shop', :'arabic');
select tests.add_member(:'shop', :'elias');

-- ── Letters ─────────────────────────────────────────────────────────────────────
select tests.rpc_as(:'simo', format('select public.start_queue(%L)', :'shop')) as s \gset
select (:'s'::jsonb ->> 'session_id') as sess, (:'s'::jsonb ->> 'line_id') as line_s \gset
select (tests.rpc_as(:'assila', format('select public.start_queue(%L)', :'shop')) ->> 'line_id') as line_a \gset
select (tests.rpc_as(:'samir', format('select public.start_queue(%L)', :'shop')) ->> 'line_id') as line_m \gset
select (tests.rpc_as(:'arabic', format('select public.start_queue(%L)', :'shop')) ->> 'line_id') as line_r \gset
select (tests.rpc_as(:'elias', format('select public.start_queue(%L)', :'shop')) ->> 'line_id') as line_e \gset

select is((select code from public.queue_lines where id = :'line_s'), 'S', 'a barber gets the first letter of his name');
select is((select code from public.queue_lines where id = :'line_a'), 'A', '...in capitals, whatever the case of the name');
select is((select code from public.queue_lines where id = :'line_m'), 'B', 'a taken letter falls back to the first free one (S taken, A taken → B)');
select is((select code from public.queue_lines where id = :'line_r'), 'C', 'a name without Latin letters gets the first free letter');
select is((select code from public.queue_lines where id = :'line_e'), 'E', 'an accented first letter counts as its plain letter');
select is((select count(distinct code)::int from public.queue_lines where queue_session_id = :'sess'), 5, 'letters are unique in the shop day');

-- ── Numbers per barber ──────────────────────────────────────────────────────────
select tests.join4('+212600009001', :'line_s') as j1 \gset
select tests.join4('+212600009002', :'line_s') as j2 \gset
select tests.join4('+212600009003', :'line_a') as j3 \gset
select tests.join4('+212600009004', :'line_s') as j4 \gset
select (:'j1'::jsonb ->> 'ticket_id') as t1, (:'j2'::jsonb ->> 'ticket_id') as t2,
       (:'j3'::jsonb ->> 'ticket_id') as t3, (:'j4'::jsonb ->> 'ticket_id') as t4 \gset

select is(tests.code_of(:'t1'), 'S-001', 'Simo''s first customer is S-001');
select is(tests.code_of(:'t2'), 'S-002', '...his second S-002');
select is(tests.code_of(:'t3'), 'A-001', 'Assila''s first customer is A-001, even though four joined before him');
select is(tests.code_of(:'t4'), 'S-003', 'Simo''s count continues on its own');
select is((select array_agg(ticket_number order by ticket_number) from public.tickets where queue_session_id = :'sess'),
  array[1, 2, 3, 4], 'the shop-wide sequence still orders and identifies every ticket');

-- ── What the customer sees ──────────────────────────────────────────────────────
select tests.svc4(format('select public.customer_get_ticket(%L, 1)', :'t3')) as v3 \gset
select is(:'v3'::jsonb ->> 'ticket_code', 'A-001', 'the ticket view carries the label');
select is((:'v3'::jsonb ->> 'people_ahead')::int, 0, '...and A-001 is first in Assila''s line');
select tests.svc4(format('select public.customer_get_ticket(%L, 1)', :'t4')) as v4 \gset
select is((:'v4'::jsonb ->> 'people_ahead')::int, 2, 'S-003 has two people ahead');

select tests.rpc_as(:'simo', format('select public.call_next_customer(%L, %L)', :'sess', :'line_s'));
select tests.rpc_as(:'simo', format('select public.start_service(%L, %L, true)', :'sess', :'t1'));
select tests.svc4(format('select public.customer_get_ticket(%L, 1)', :'t2')) as v2 \gset
select is(:'v2'::jsonb ->> 'now_serving_code', 'S-001', '"now serving" is shown as a label');
select is(tests.svc4(format('select public.customer_get_ticket(%L, 1)', :'t3')) ->> 'now_serving_code', null,
  '...of the customer''s own barber only (Assila serves nobody)');

-- ── WhatsApp ────────────────────────────────────────────────────────────────────
select tests.rpc_as(:'assila', format('select public.call_next_customer(%L, %L)', :'sess', :'line_a')); -- the only message (D-21)
select ok(exists (select 1 from public.claim_notifications(100) c where c ->> 'ticket_id' = :'t3' and c ->> 'ticket_code' = 'A-001'),
  'WhatsApp messages carry the label the customer sees');

-- ── Moving keeps the ticket ─────────────────────────────────────────────────────
select tests.rpc_as(:'simo', format('select public.move_ticket(%L, %L, %L)', :'sess', :'t4', :'line_a'));
select is(tests.code_of(:'t4'), 'S-003', 'a moved customer keeps his ticket label');
select is(tests.svc4(format('select public.customer_get_ticket(%L, 1)', :'t4')) ->> 'people_ahead', '1',
  '...and his place by join order (behind A-001, who joined earlier)');
select tests.join4('+212600009005', :'line_a') as j5 \gset
select is(tests.code_of((:'j5'::jsonb ->> 'ticket_id')::uuid), 'A-002', 'moves do not use up the new barber''s numbers');

-- ── Closing and reopening a line keeps letter and count ─────────────────────────
select tests.rpc_as(:'elias', format('select public.close_line(%L, %L)', :'sess', :'line_e'));
update public.profiles set full_name = 'Zak' where id = :'elias';
select tests.rpc_as(:'elias', format('select public.start_queue(%L)', :'shop'));
select is((select code from public.queue_lines where id = :'line_e'), 'E', 'a reopened line keeps its letter for the day');
select tests.join4('+212600009006', :'line_e') as j6 \gset
select is(tests.code_of((:'j6'::jsonb ->> 'ticket_id')::uuid), 'E-001', 'and continues its own count');

-- ── Privacy and access ──────────────────────────────────────────────────────────
select tests.authenticate_as(:'assila');
select is((select ticket_code from public.tickets where id = :'t3'), 'A-001', 'shop members can read the label');
select is((select code from public.queue_lines where id = :'line_a'), 'A', '...and the barber letters');
select tests.as_postgres();
select tests.authenticate_as(:'outsider');
select is((select count(*)::int from public.tickets where queue_session_id = :'sess'), 0, 'outsiders see no tickets');
select tests.as_postgres();
select ok(not has_function_privilege('authenticated', 'app.pick_line_code(uuid, text)', 'execute'),
  'the letter picker is not callable by clients');

-- ── Old tickets without a line keep the plain number ────────────────────────────
insert into public.tickets (shop_id, queue_session_id, ticket_number, customer_name, customer_phone,
                            whatsapp_consent, consent_at, consent_text_version)
values (:'shop', :'sess', 999, 'Legacy', '+212600009099', true, now(), 'v1') returning id as legacy \gset
select is(tests.code_of(:'legacy'), null, 'a ticket without a line has no label (shown as its number)');

select * from finish();
rollback;
