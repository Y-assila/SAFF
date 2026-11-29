-- Optional shop Wi-Fi, printed on the QR poster so customers with a WhatsApp-only mobile pass
-- (no web data) can still open their ticket. Owner-editable like the other settings; never shown
-- on public pages or returned by public RPCs (only on the barber/admin poster, which is printed anyway).

alter table public.shop_settings
  add column wifi_name text check (wifi_name is null or char_length(wifi_name) between 1 and 32),
  add column wifi_password text check (wifi_password is null or char_length(wifi_password) between 8 and 63),
  add constraint shop_settings_wifi_password_needs_name check (wifi_password is null or wifi_name is not null);

grant update (wifi_name, wifi_password) on public.shop_settings to authenticated;

-- The SAFF console prints the same poster: include the Wi-Fi in the admin shop view.
create or replace function public.admin_get_shop(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform app.require_platform_admin();
  select jsonb_build_object(
    'id', s.id, 'name', s.name, 'slug', s.slug, 'address', s.address, 'phone', s.phone,
    'timezone', s.timezone, 'default_locale', s.default_locale, 'is_active', s.is_active, 'created_at', s.created_at,
    'wifi_name', st.wifi_name, 'wifi_password', st.wifi_password,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', u.id, 'email', u.email, 'role', m.role, 'added_at', m.created_at,
               'last_sign_in_at', u.last_sign_in_at,
               'disabled', coalesce(u.banned_until > now(), false),
               'must_change_password', coalesce(u.raw_app_meta_data ->> 'must_change_password', '') = 'true',
               'is_platform_admin', exists (select 1 from public.platform_admins pa where pa.user_id = u.id))
             order by m.role, u.email)
        from public.shop_members m join auth.users u on u.id = m.user_id
       where m.shop_id = s.id), '[]'::jsonb))
    into v
    from public.shops s left join public.shop_settings st on st.shop_id = s.id
   where s.id = p_shop_id;
  if v is null then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  return v;
end $$;

