begin;
\ir _helpers.psql
select plan(14);

create function tests.auth_aal(p_user uuid, p_aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function tests.auth_aal(uuid, text) to authenticated;

select tests.create_user('barber-terms@saff.test') as barber \gset
select tests.create_user('admin-erase@saff.test') as admin \gset
insert into public.platform_admins (user_id) values (:'admin');

-- ── Terms acceptance ──
select ok(not has_table_privilege('authenticated', 'public.terms_acceptances', 'select'), 'terms_acceptances is not readable directly');
select tests.authenticate_as(:'barber');
select is((select public.terms_status('draft-2026-11') ->> 'accepted'), 'false', 'not accepted yet');
select lives_ok($$select public.accept_terms('draft-2026-11')$$, 'a barber accepts the terms');
select is((select public.terms_status('draft-2026-11') ->> 'accepted'), 'true', 'acceptance is recorded');
select lives_ok($$select public.accept_terms('draft-2026-11')$$, 'accepting twice is harmless');
select is((select public.terms_status('v2') ->> 'accepted'), 'false', 'a new version needs a new acceptance');
select throws_ok($$select public.accept_terms('Bad Version!')$$, 'P0001', 'invalid_input', 'versions are validated');
select tests.as_postgres();
select is((select count(*)::int from public.terms_acceptances where user_id = :'barber'), 1, 'one row per user and version');
select tests.as_anon();
select throws_ok($$select public.accept_terms('draft-2026-11')$$, '42501', null, 'anonymous visitors cannot call it');
select tests.as_postgres();

-- ── Erasure ──
select tests.create_shop('erase-a') as shop_a \gset
select tests.create_shop('erase-b') as shop_b \gset
select tests.open_session(:'shop_a') as sa \gset
select tests.open_session(:'shop_b') as sb \gset
select tests.add_ticket(:'sa', '+212600000777', 'Erase Me') as t1 \gset
select tests.add_ticket(:'sb', '+212600000777', 'Erase Me') as t2 \gset
select tests.add_ticket(:'sa', '+212600000778', 'Keep Me') as t3 \gset

select tests.auth_aal(:'admin', 'aal1');
select throws_ok($$select public.admin_erase_customer('+212600000777')$$, 'P0001', 'not_authorized', 'erasure needs two-factor');
select tests.as_postgres();
select tests.auth_aal(:'admin', 'aal2');
select is((select public.admin_erase_customer('+212600000777') ->> 'tickets'), '2', 'every ticket with that number, in every shop');
select throws_ok($$select public.admin_erase_customer('0600000777')$$, 'P0001', 'invalid_input', 'the number must be E.164');
select tests.as_postgres();

select ok((select bool_and(customer_name is null and customer_phone is null and anonymized_at is not null)
             from public.tickets where id in (:'t1', :'t2'))
          and (select customer_name = 'Keep Me' from public.tickets where id = :'t3'),
  'only that customer is erased');
select is((select details::text from public.admin_audit_log where action = 'customer_data_erased' and actor_id = :'admin'),
  '{"tickets": 2}', 'the audit entry has the count and never the number');

select * from finish();
rollback;
