-- "Needs attention" in the SAFF console (decision D-24): shops with far more tickets or WhatsApp
-- messages today than usual. At least 30 today and at least 3 × their usual day.
begin;
\ir _helpers.psql
select plan(13);

create function tests.auth_with(p_user uuid, p_aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function tests.auth_with(uuid, text) to authenticated;

-- A shop day (days_ago 0 = today, in the shop's time zone) with n tickets.
create function tests.day(p_shop uuid, p_days_ago int, p_tickets int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_sess uuid := tests.open_session(p_shop, app.shop_today(p_shop) - p_days_ago);
begin
  for i in 1..p_tickets loop
    perform tests.add_ticket(v_sess, '+2126' || lpad((abs(hashtext(v_sess::text)) % 1000)::text, 3, '0') || lpad(i::text, 5, '0'));
  end loop;
  if p_days_ago > 0 then -- an earlier day is over (one live day per shop)
    update public.queue_sessions set status = 'finished', closed_at = now() where id = v_sess;
  end if;
  return v_sess;
end $$;

-- n WhatsApp messages on the session's first ticket, with the given status.
create function tests.messages(p_sess uuid, p_n int, p_status public.notification_status default 'sent') returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tickets;
begin
  select * into t from public.tickets where queue_session_id = p_sess order by ticket_number limit 1;
  for i in 1..p_n loop
    insert into public.notifications (shop_id, ticket_id, notification_type, dedupe_key, status)
    values (t.shop_id, t.id, 'turn_approaching', p_status::text || i, p_status);
  end loop;
end $$;

create function tests.flagged(p_shop uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select x from jsonb_array_elements(app.shop_attention()) x where (x ->> 'shop_id')::uuid = p_shop;
$$;

select tests.create_user('admin@attention.test') as admin \gset
select tests.create_user('owner@attention.test') as owner \gset
insert into public.platform_admins (user_id) values (:'admin');

-- A usually quiet shop (10 a day) with 35 today.
select tests.create_shop('spike-shop') as spike \gset
select tests.add_member(:'spike', :'owner', 'owner');
select tests.day(:'spike', 1, 10); select tests.day(:'spike', 2, 10); select tests.day(:'spike', 3, 10);
select tests.day(:'spike', 0, 35);
-- A busy shop (20 a day) with 40 today: busy, not unusual.
select tests.create_shop('busy-shop') as busy \gset
select tests.day(:'busy', 1, 20); select tests.day(:'busy', 2, 20);
select tests.day(:'busy', 0, 40);
-- A new shop with 29 today: below the floor.
select tests.create_shop('new-shop') as fresh \gset
select tests.day(:'fresh', 0, 29) as fresh_today \gset
select tests.messages(:'fresh_today', 40, 'suppressed'); -- held back by the limit: never sent, not counted
-- A shop with few tickets but 30 messages today (a barber calling over and over).
select tests.create_shop('calls-shop') as calls \gset
select tests.day(:'calls', 0, 5) as calls_today \gset
select tests.messages(:'calls_today', 30);
-- A suspended shop is not listed.
select tests.create_shop('off-shop') as off \gset
select tests.day(:'off', 0, 50);
update public.shops set is_active = false where id = :'off';
-- An old spike outside the last 28 days does not count as usual.
select tests.create_shop('old-shop') as old \gset
select tests.day(:'old', 40, 100);
select tests.day(:'old', 0, 30);

select is((tests.flagged(:'spike') ->> 'tickets_today')::int, 35, 'a quiet shop with 35 tickets today is flagged');
select is((tests.flagged(:'spike') ->> 'tickets_usual')::int, 10, '...next to its usual day');
select is(tests.flagged(:'busy'), null, 'a busy shop at twice its usual day is not');
select is(tests.flagged(:'fresh'), null, 'under 30 tickets is never flagged, and held-back messages do not count');
select is((tests.flagged(:'calls') ->> 'messages_today')::int, 30, '30 WhatsApp messages today flag a shop');
select is((tests.flagged(:'calls') ->> 'tickets_today')::int, 5, '...whatever its tickets');
select ok((tests.flagged(:'calls') ->> 'messages_unusual')::boolean and not (tests.flagged(:'calls') ->> 'tickets_unusual')::boolean,
  '...and says which number is unusual');
select is(tests.flagged(:'off'), null, 'suspended shops are not listed');
select is((tests.flagged(:'old') ->> 'tickets_usual')::int, 0, 'days older than 28 are ignored');
select ok((select min(ord) from jsonb_array_elements(app.shop_attention()) with ordinality e(x, ord) where (x ->> 'shop_id')::uuid = :'spike')
         < (select min(ord) from jsonb_array_elements(app.shop_attention()) with ordinality e(x, ord) where (x ->> 'shop_id')::uuid = :'calls'),
  'the busiest day comes first');
select tests.as_postgres();

-- Who sees it.
select tests.auth_with(:'admin', 'aal2');
select is((select count(*)::int from jsonb_array_elements(public.admin_overview() -> 'attention') x
            where (x ->> 'shop_id')::uuid in (:'spike', :'busy', :'fresh', :'calls', :'off', :'old')), 3,
  'the console overview lists them');
select tests.as_postgres();
select tests.auth_with(:'owner', 'aal2');
select throws_ok($$select public.admin_overview()$$, 'P0001', 'not_authorized', 'an owner cannot');
select tests.as_postgres();
select ok(not has_function_privilege('authenticated', 'app.shop_attention()', 'execute'), 'the list is not callable through the API');

select * from finish();
rollback;
