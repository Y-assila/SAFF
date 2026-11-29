begin;
\ir _helpers.psql
select plan(9);

select tests.create_shop('wifi-a') as shop_a \gset
select tests.create_user('wifi-owner@saff.test') as owner \gset
select tests.create_user('wifi-barber@saff.test') as barber \gset
select tests.add_member(:'shop_a', :'owner', 'owner');
select tests.add_member(:'shop_a', :'barber', 'barber');

select has_column('public', 'shop_settings', 'wifi_name', 'shop_settings has wifi_name');
select is((select wifi_name from public.shop_settings where shop_id = :'shop_a'), null, 'Wi-Fi is off by default');

-- The owner sets it, like the other settings.
select tests.authenticate_as(:'owner');
update public.shop_settings set wifi_name = 'Salon Atlas', wifi_password = 'atlas-2026' where shop_id = :'shop_a';
select tests.as_postgres();
select results_eq(format('select wifi_name, wifi_password from public.shop_settings where shop_id = %L', :'shop_a'),
  $$values ('Salon Atlas'::text, 'atlas-2026'::text)$$, 'an owner can set the shop Wi-Fi');

-- A barber (not owner) cannot change it: the policy filters the row out.
select tests.authenticate_as(:'barber');
update public.shop_settings set wifi_name = 'Hacked' where shop_id = :'shop_a';
select is((select wifi_name from public.shop_settings where shop_id = :'shop_a'), 'Salon Atlas', 'a barber cannot change the Wi-Fi');
select tests.as_postgres();

-- Validation.
select throws_ok(format($$update public.shop_settings set wifi_password = 'short' where shop_id = %L$$, :'shop_a'),
  '23514', null, 'WPA passwords are 8 to 63 characters');
select throws_ok(format($$update public.shop_settings set wifi_name = null where shop_id = %L$$, :'shop_a'),
  '23514', null, 'a password needs a network name');
select lives_ok(format($$update public.shop_settings set wifi_password = null where shop_id = %L$$, :'shop_a'),
  'an open network has a name and no password');

-- Never exposed to anonymous visitors.
select ok(not has_table_privilege('anon', 'public.shop_settings', 'select'), 'anonymous visitors cannot read shop settings');

-- The SAFF console sees it on the shop page (to print the poster).
select tests.create_user('wifi-admin@saff.test') as admin \gset
insert into public.platform_admins (user_id) values (:'admin');
select set_config('request.jwt.claims', json_build_object('sub', :'admin', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select is((select public.admin_get_shop(:'shop_a') ->> 'wifi_name'), 'Salon Atlas', 'admin_get_shop includes the Wi-Fi');

select * from finish();
rollback;
