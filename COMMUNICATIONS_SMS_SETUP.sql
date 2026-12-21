-- Optional preparation only. Does not enable SMS delivery.
-- Apply in the Supabase SQL editor after review.
create table if not exists public.venom_sms_preferences (
  phone text primary key check (phone ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$'),
  consent_at timestamptz,
  consent_source text,
  consent_notice text,
  opted_out_at timestamptz,
  check (consent_at is null or (consent_source is not null and consent_notice is not null))
);
alter table public.venom_sms_preferences enable row level security;
revoke all on public.venom_sms_preferences from public, anon, authenticated;
grant select, insert, update on public.venom_sms_preferences to service_role;
-- No consent is inferred from registration or existing phone numbers.
-- No records are inserted by this migration.

-- Durable per-address sending claims. Never clear claims without reviewing Twilio logs.
create table if not exists public.venom_sms_delivery_claims (
 campaign text not null,
 phone text not null,
 state text not null check (state in ('claimed','accepted','failed','skipped','unknown')),
 provider_sid text,
 created_at timestamptz not null default now(),
 primary key(campaign,phone)
);
alter table public.venom_sms_delivery_claims enable row level security;
revoke all on public.venom_sms_delivery_claims from public, anon, authenticated;
grant select,insert,update on public.venom_sms_delivery_claims to service_role;

-- First explicit opt-in only. Automated re-consent may not erase a STOP.
create or replace function public.venom_sms_first_opt_in(p_phone text,p_source text,p_notice text)
returns void language sql security definer set search_path=public as $$
 insert into public.venom_sms_preferences(phone,consent_at,consent_source,consent_notice)
 values(p_phone,now(),p_source,p_notice)
 on conflict(phone) do nothing;
$$;
revoke all on function public.venom_sms_first_opt_in(text,text,text) from public, anon, authenticated;
grant execute on function public.venom_sms_first_opt_in(text,text,text) to service_role;
