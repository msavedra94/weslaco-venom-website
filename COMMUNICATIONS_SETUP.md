# Venom Communications Center

## Email rollout
- Existing Netlify environment variables: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY), RESEND_API_KEY and EMAIL_FROM.
  No credentials belong in GitHub.
- Live announcement email defaults to OFF. After reviewing the deployment, set
  COMMUNICATIONS_EMAIL_ENABLED=true in Netlify's **production Functions** environment,
  then redeploy. Do not enable in preview deployments.
- Optional COMMUNICATIONS_SIGNING_KEY: high-entropy server-only key; keep stable
  to preserve old unsubscribe links. Otherwise the service key signs them.
- Use admin.html, select a division or all, write the announcement, preview,
  then confirm and type SEND. Current limit 100 unique emails per batch;
  select smaller divisions for larger audiences. Resend quota and domain
  configuration still apply. Each address receives its own email, not a visible
  distribution list. Accepted is not the same as delivered. Check Resend logs.
- Resend batch idempotency protects an identical subject/message/recipient list
  within its idempotency window. On uncertain delivery, check Resend before
  retrying; do not modify an uncertain batch to bypass duplicate protection.
- Canceled and expired registrations are not recipients. Any existing
  reminders_disabled flag for a matching email suppresses announcements across
  all divisions, even if the flag was set by a cancellation. This deliberately
  favors respecting opt-outs; some families may need manual follow-up.
- Email syntax checks cannot guarantee deliverability or catch every typo.
- Existing transactional reservation confirmations are untouched.

## SMS preparation (no SMS send path enabled)
Current phone numbers are NOT evidence of SMS consent. The dashboard counts
unique valid US numbers but treats them all as ineligible for SMS. The SMS
and combined channels are previews only; the endpoint rejects attempts to send.
Before activation:
1. Apply COMMUNICATIONS_SMS_SETUP.sql to Supabase. It creates an RLS-protected
   preference table; only the server service role may access it.
2. Collect separate, voluntary opt-in from guardians, with the exact consent
   wording, timestamp, source, purpose, expected frequency, message/data rates,
   STOP/HELP and privacy policy. Existing families must independently opt in;
   never bulk-mark phone numbers as consented.
3. Set up a Twilio Messaging Service with a registered/approved US sender and
   Advanced Opt-Out. Set Netlify server variables TWILIO_ACCOUNT_SID,
   TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID, and TWILIO_OPT_OUT_WEBHOOK_URL
   to the exact public URL https://weslacovenom.com/.netlify/functions/twilio-opt-out.
   Configure the Messaging Service inbound webhook to that exact URL (POST).
4. The webhook verifies the Twilio signature and account/service IDs and records
   STOP in the preference table. START alone is not treated as new consent.
   Test with Twilio test data and verify STOP is persisted; do not send live texts.
5. A future SMS sender must join active registration phones to explicit consent
   records, require consent_at and evidence, exclude any opted_out_at, recheck
   just before delivery, use the same Messaging Service, append sender identity
   and STOP instructions, enforce delivery limits and idempotency, and honor
   Twilio carrier filtering. Build and test the guardian consent collection and
   sender before enabling live SMS. No SMS provider call is currently implemented.

## Local safe tests
Run `node --test tests/communications.test.cjs` with Node 18+.
Tests replace fetch with a fake implementation; no external requests are made.
