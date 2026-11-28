-- SAFF · legal readiness (28 Nov 2026).
--  1. Barbers accept the terms of use and privacy policy, recorded per version (who, which version, when).
--  2. The SAFF team can erase a customer's personal data on request (Law 09-08), before the
--     automatic 30-day anonymisation, with an audit entry that never contains the phone number.

-- ── 1. Terms acceptance ─────────────────────────────────────────────────────────────────────
create table public.terms_acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null check (version ~ '^[a-z0-9.-]{1,40}$'),
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table public.terms_acceptances enable row level security; -- no policies: the RPCs below only
revoke all on public.terms_acceptances from anon, authenticated;

/** The caller's acceptance of one version: {accepted, accepted_at}. */
create function public.terms_status(p_version text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('accepted', a.accepted_at is not null, 'accepted_at', a.accepted_at)
    from (select (select accepted_at from public.terms_acceptances
                   where user_id = (select auth.uid()) and version = p_version) as accepted_at) a;
$$;

/** Records that the caller accepts this version (idempotent: the first acceptance time is kept). */
create function public.accept_terms(p_version text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_version is null or p_version !~ '^[a-z0-9.-]{1,40}$' then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  insert into public.terms_acceptances (user_id, version) values (auth.uid(), p_version)
  on conflict (user_id, version) do nothing;
  return public.terms_status(p_version);
end $$;

-- ── 2. Erasure on request ───────────────────────────────────────────────────────────────────
/**
 * Removes the name and phone number from every ticket that used this number (all shops), and the
 * phone from their WhatsApp notifications (pending messages are then suppressed by the outbox).
 * Statistics stay, without personal data. Admin with two-factor only.
 */
create function public.admin_erase_customer(p_phone_e164 text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := app.require_platform_admin(); v_ids uuid[];
begin
  if p_phone_e164 is null or p_phone_e164 !~ '^[+][1-9][0-9]{7,14}$' then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(id), '{}') into v_ids from public.tickets where customer_phone = p_phone_e164;
  if cardinality(v_ids) > 0 then
    update public.tickets set customer_name = null, customer_phone = null, anonymized_at = coalesce(anonymized_at, now())
     where id = any (v_ids);
    update public.notifications set recipient_phone = null where ticket_id = any (v_ids);
  end if;
  perform app.audit(v_actor, 'customer_data_erased', null, null, jsonb_build_object('tickets', cardinality(v_ids)));
  return jsonb_build_object('tickets', cardinality(v_ids));
end $$;

-- ── Exposure ────────────────────────────────────────────────────────────────────────────────
revoke execute on function public.terms_status(text), public.accept_terms(text), public.admin_erase_customer(text)
  from public, anon, authenticated, service_role;
grant execute on function public.terms_status(text), public.accept_terms(text), public.admin_erase_customer(text) to authenticated;
