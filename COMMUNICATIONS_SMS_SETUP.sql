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
