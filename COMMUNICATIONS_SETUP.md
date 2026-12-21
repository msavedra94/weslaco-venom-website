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
  all divisions, including ambiguous legacy cancellation flags. New cancellations
  no longer set this flag. For one active parent, the preview offers Restore
  email eligibility only when an administrator confirms the guardian explicitly
  requested to receive announcements and reminders again. This clears the
  matching email preference without changing any registration status. Preview
  again before sending. Never use it to override a parent's actual opt-out.
- Email syntax checks cannot guarantee deliverability or catch every typo.
- Existing transactional reservation confirmations are untouched.

## SMS setup and activation
1. Create a Twilio account and obtain an approved SMS-enabled US local (A2P
   10DLC) number with a Messaging Service. Complete the applicable sender
   registration and campaign approval before live messaging.
2. Apply COMMUNICATIONS_SMS_SETUP.sql in Supabase. It is safe to rerun if the
   original preference table already exists. It creates private preference and
   delivery-claim tables plus a first-opt-in function. No consent is inferred.
3. Set production-only Netlify Functions variables TWILIO_ACCOUNT_SID,
   TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID, TWILIO_OPT_IN_NUMBER
   (E.164 format), and TWILIO_OPT_OUT_WEBHOOK_URL (exact URL:
   https://weslacovenom.com/.netlify/functions/twilio-opt-out).
   Keep credentials server-side. Enable Advanced Opt-Out, configure VENOM as an
   opt-in keyword, STOP and HELP messages, and POST inbound webhook delivery.
4. Review the SMS privacy/terms and consent wording on
   /.netlify/functions/sms-subscribe. Confirm it reflects organization practice.
   Set COMMUNICATIONS_SMS_READY=true only after setup; the page then displays
   the number and explicit keyword instructions. Email parents that link or
   share it in person; never solicit consent via unsolicited SMS.
   A signed Twilio START event with exact keyword VENOM and matching recipient
   number is required before first consent. STOP suppresses the phone and
   bare START does not restore consent. Re-consent after STOP requires a
   separate documented process and provider unblock; no automatic reset.
5. Verify the actual webhook and opt-in using your own consenting test number,
   then verify STOP. When ready, set COMMUNICATIONS_SMS_ENABLED=true for
   production Functions and redeploy. Keep both flags off in deploy previews.
6. In admin.html, select SMS and a division or all, preview the actual
   eligible audience, review message, confirm and type SEND. Each batch
   includes up to 100 phones and is sent in chunks of 10, with consent
   rechecked immediately before sending. Identical body/phone combinations
   are deduplicated for the UTC day across divisions. Network uncertainty
   and failed delivery claims are not automatically retried. Review Twilio
   logs before attempting further delivery. Email and SMS are sent separately;
   the combined selection is preview-only. Twilio accepted does not mean
   delivered. SMS lengths and carrier fees vary; avoid unnecessary long texts.

## Local safe tests
Run `node --test tests/communications.test.cjs` with Node 18+.
Tests replace fetch with a fake implementation; no external requests are made.
