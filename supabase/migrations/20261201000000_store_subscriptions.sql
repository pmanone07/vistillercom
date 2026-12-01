-- =============================================================================
-- Medlemskap kjøpt i App Store / Google Play (via RevenueCat)
--
-- * Organisasjonen har fortsatt ett sett medlemskapsfelt (subscription_status,
--   access_until, cancel_at_period_end). Nå sier membership_source hvor det
--   kommer fra: 'stripe' (nettsiden), 'app_store' eller 'play_store'.
--   Tomt = Stripe (alle eksisterende medlemskap), så ingen mister tilgang.
-- * I RevenueCat er organisasjonens id kunde-id (app user id). Kjøpet hører
--   altså til organisasjonen, ikke til én administrator.
-- * Et løpende medlemskap fra én kilde overskrives aldri av en annen kilde.
--   Da kan ikke en sen Stripe-hendelse slette et App Store-kjøp, eller omvendt.
--
-- Trygg å kjøre flere ganger. Endrer ingen eksisterende data.
-- =============================================================================

alter table public.organizations
  add column if not exists membership_source text,
  add column if not exists store_product_id  text,
  add column if not exists store_environment text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'organizations_membership_source_check') then
    alter table public.organizations add constraint organizations_membership_source_check
      check (membership_source is null or membership_source in ('stripe', 'app_store', 'play_store'));
  end if;
end;
$$;

-- Løpende = samme regel som membershipIsActive() i lib/membership.ts.
create or replace function public.membership_is_live(p_status text, p_access_until timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(p_status in ('active', 'trialing', 'past_due') and p_access_until > now(), false);
$$;

-- Stripe (nettsiden). Samme signatur som før, men rører ikke et løpende
-- App Store- eller Google Play-medlemskap (da lagres bare Stripe-id-ene).
create or replace function public.set_org_membership(
  p_org_id               uuid,
  p_customer_id          text,
  p_subscription_id      text,
  p_status               text,
  p_access_until         timestamptz,
  p_cancel_at_period_end boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
begin
  select o.* into v_org
  from public.organizations o
  where (p_org_id is not null and o.id = p_org_id)
     or (p_org_id is null and p_subscription_id is not null and o.stripe_subscription_id = p_subscription_id)
  limit 1;
  if v_org.id is null then
    raise exception 'VS_NOT_FOUND';
  end if;

  if v_org.membership_source in ('app_store', 'play_store')
     and public.membership_is_live(v_org.subscription_status, v_org.access_until) then
    update public.organizations
    set stripe_customer_id     = coalesce(p_customer_id, stripe_customer_id),
        stripe_subscription_id = coalesce(p_subscription_id, stripe_subscription_id)
    where id = v_org.id;
    return v_org.id;
  end if;

  update public.organizations
  set stripe_customer_id     = coalesce(p_customer_id, stripe_customer_id),
      stripe_subscription_id = coalesce(p_subscription_id, stripe_subscription_id),
      subscription_status    = p_status,
      access_until           = p_access_until,
      cancel_at_period_end   = coalesce(p_cancel_at_period_end, false),
      membership_source      = 'stripe'
  where id = v_org.id;
  return v_org.id;
end;
$$;

revoke execute on function public.set_org_membership(uuid, text, text, text, timestamptz, boolean)
  from public, anon, authenticated;
grant execute on function public.set_org_membership(uuid, text, text, text, timestamptz, boolean)
  to service_role;

-- App Store / Google Play. Kalles av ViStiller-serveren (service role) etter at
-- den har hentet kunden fra RevenueCat. Returnerer:
--   'updated'   – medlemskapet er lagret
--   'skipped'   – organisasjonen har et løpende Stripe-medlemskap, som beholdes
create or replace function public.set_org_store_membership(
  p_org_id               uuid,
  p_source               text,
  p_status               text,
  p_access_until         timestamptz,
  p_cancel_at_period_end boolean,
  p_product_id           text,
  p_environment          text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
begin
  if p_source not in ('app_store', 'play_store') then
    raise exception 'VS_INVALID_SOURCE';
  end if;

  select o.* into v_org from public.organizations o where o.id = p_org_id for update;
  if v_org.id is null then
    raise exception 'VS_NOT_FOUND';
  end if;

  if coalesce(v_org.membership_source, 'stripe') = 'stripe'
     and public.membership_is_live(v_org.subscription_status, v_org.access_until) then
    return 'skipped';
  end if;

  update public.organizations
  set subscription_status  = p_status,
      access_until         = p_access_until,
      cancel_at_period_end = coalesce(p_cancel_at_period_end, false),
      membership_source    = p_source,
      store_product_id     = p_product_id,
      store_environment    = p_environment
  where id = v_org.id;
  return 'updated';
end;
$$;

revoke execute on function public.set_org_store_membership(uuid, text, text, timestamptz, boolean, text, text)
  from public, anon, authenticated;
grant execute on function public.set_org_store_membership(uuid, text, text, timestamptz, boolean, text, text)
  to service_role;
