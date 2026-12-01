begin;
\ir _helpers.psql
select plan(12);

create function tests.svc2(p_sql text) returns jsonb language plpgsql as $$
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
grant execute on function tests.svc2(text) to service_role;

create function tests.join2(p_slug text, p_phone text, p_req uuid default gen_random_uuid()) returns jsonb language sql as $$
  select tests.svc2(format('select public.join_queue(%L, %L, %L, %L, %L, %L, %L)',
                           p_slug, 'Client', p_phone, 'fr', true, 'consent-v1', p_req));
$$;

select tests.create_shop('harden-shop') as shop \gset
select tests.create_user('harden-barber@test.local') as barber \gset
select tests.add_member(:'shop', :'barber');
select tests.rpc_as(:'barber', format('select public.start_queue(%L)', :'shop')) ->> 'session_id' as sess \gset

-- ── F1: a revoked link cannot be recovered by replaying the join ──────────
select gen_random_uuid() as req \gset
select tests.join2('harden-shop', '+212655100001', :'req') as j \gset
select is(tests.join2('harden-shop', '+212655100001', :'req') ->> 'token_version', '1', 'a quick retry still gets its token back');
select tests.rpc_as(:'barber', format('select public.reissue_ticket_link(%L, %L)', :'sess', :'j'::jsonb ->> 'ticket_id'));
select is(tests.join2('harden-shop', '+212655100001', :'req'), '{"result":"existing"}'::jsonb,
  'after the barber revokes the link, replaying the join returns no token');

select gen_random_uuid() as req2 \gset
select tests.join2('harden-shop', '+212655100002', :'req2') as j2 \gset
update public.tickets set created_at = now() - interval '11 minutes' where id = (:'j2'::jsonb ->> 'ticket_id')::uuid;
select is(tests.join2('harden-shop', '+212655100002', :'req2'), '{"result":"existing"}'::jsonb,
  'after the 10-minute retry window, a replay returns no token');

-- ── F5: link re-sends are throttled ───────────────────────────────────────
select throws_ok(format('select tests.rpc_as(%L, %L)', :'barber',
                 format('select public.reissue_ticket_link(%L, %L)', :'sess', :'j'::jsonb ->> 'ticket_id')),
  'P0001', 'rate_limited', 'a second re-send of the same ticket within 2 minutes is refused');
alter table public.queue_events disable trigger queue_events_append_only; -- test only: age the event
update public.queue_events set created_at = now() - interval '3 minutes'
 where ticket_id = (:'j'::jsonb ->> 'ticket_id')::uuid and event_type = 'link_reissued';
alter table public.queue_events enable trigger queue_events_append_only;
select is(tests.rpc_as(:'barber', format('select public.reissue_ticket_link(%L, %L)', :'sess', :'j'::jsonb ->> 'ticket_id')) ->> 'result',
  'reissued', 'after 2 minutes the barber can re-send again');
insert into public.queue_events (shop_id, ticket_id, actor_type, actor_user_id, event_type)
  select :'shop', null, 'barber', :'barber', 'link_reissued' from generate_series(1, 19);
select throws_ok(format('select tests.rpc_as(%L, %L)', :'barber',
                 format('select public.reissue_ticket_link(%L, %L)', :'sess', :'j2'::jsonb ->> 'ticket_id')),
  'P0001', 'rate_limited', 'at most 20 re-sends per barber per hour');

-- ── F3: a full queue gives the same answer whether or not the phone is in it ──
update public.shop_settings set max_active_tickets = 2 where shop_id = :'shop';
select throws_ok($$select tests.join2('harden-shop', '+212655100001')$$, 'P0001', 'queue_full',
  'a phone already in a full queue gets queue_full, not existing');
select throws_ok($$select tests.join2('harden-shop', '+212655100009')$$, 'P0001', 'queue_full',
  'a phone not in a full queue gets the same queue_full');
update public.shop_settings set max_active_tickets = 40 where shop_id = :'shop';
select is(tests.join2('harden-shop', '+212655100001'), '{"result":"existing"}'::jsonb,
  'with room in the queue, a duplicate phone still gets "existing" (no id, number or name)');

-- ── F11: the per-shop cap counts only created tickets ─────────────────────
select tests.create_shop('harden-busy') as busy \gset
select tests.open_session(:'busy') as busy_sess \gset
update public.shop_settings set max_active_tickets = 500 where shop_id = :'busy';
select count(tests.add_ticket(:'busy_sess', '+2126551' || lpad(g::text, 5, '0'))) from generate_series(1, 119) g;
select is(tests.join2('harden-busy', '+212655200001') ->> 'result', 'created', 'the 120th ticket in 10 minutes is accepted');
select throws_ok($$select tests.join2('harden-busy', '+212655200002')$$, 'P0001', 'rate_limited',
  'the 121st ticket created in 10 minutes is refused');

-- ── F9: the reveal cap is serialized per barber ───────────────────────────
select ok((select prosrc from pg_proc where oid = 'public.reveal_phone(uuid)'::regprocedure) like '%pg_advisory_xact_lock%',
  'reveal_phone takes a per-barber lock before counting (no check-then-insert race)');

select * from finish();
rollback;
