// One-time owner-requested test. This signed platform event expires automatically.
// No public registration is created or updated.
const { db, escapeHtml, reply } = require('./_shared.cjs');
const requestedAt = "2026-12-22T18:38:11.164Z";
const expiresAt = "2026-12-22T18:53:11.164Z";
const idempotencyKey = "venom-presidents-test-20261222T183811164Z";
exports.handler = async (event) => {
  if (Date.now() < Date.parse(requestedAt) || Date.now() > Date.parse(expiresAt)) return reply(200,{skipped:true});
  try {
    const envelope = JSON.parse(event.body || '{}');
    const deployment = envelope.payload || envelope.deploy || envelope;
    if ((deployment.context && deployment.context !== 'production') || (deployment.branch && deployment.branch !== 'main')) return reply(200,{skipped:true});
    const recipients = [...new Set(String(process.env.VENOM_PRESIDENT_EMAILS || '').split(',').map(e=>e.trim().toLowerCase()).filter(Boolean))];
    if (recipients.length !== 3 || !process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) throw Error('Missing private test configuration');
    const rows = await db('venom_reservations',{query:'?select=id,player_name,division_id,status,created_at&status=in.(reserved,paid)&created_at=lte.'+encodeURIComponent(requestedAt)+'&order=created_at.desc,id.desc&limit=1'});
    const row = rows?.[0];
    if (!row) throw Error('No active recent registration');
    const divisions = await db('venom_divisions',{query:'?select=name,season&id=eq.'+encodeURIComponent(row.division_id)+'&limit=1'});
    const division = divisions?.[0];
    const label = division ? [division.season,division.name].filter(Boolean).join(' • ') : 'See admin dashboard';
    const registered = new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Chicago'}).format(new Date(row.created_at));
    const html = `<div style="font-family:Arial,sans-serif;color:#17121c;max-width:560px;margin:auto"><div style="background:#20112f;padding:20px;text-align:center;color:white"><img src="https://weslacovenom.com/assets/weslaco-venom-email-logo.jpg" alt="Weslaco Venom Football" width="160" style="display:block;margin:auto"><h2>TEST — NEW ATHLETE REGISTRATION</h2></div><div style="padding:20px;border:1px solid #dcd5e5"><p>This is a one-time test of the leadership notification using the latest existing active registration. No new registration was created.</p><p><strong>Athlete:</strong> ${escapeHtml(row.player_name)}</p><p><strong>Program &amp; division:</strong> ${escapeHtml(label)}</p><p><strong>Registered:</strong> ${escapeHtml(registered)} CT</p><p><strong>Venom payment:</strong> ${row.status==='paid'?'Paid':'Pending verification'}</p><p><a href="https://weslacovenom.com/admin.html" style="display:inline-block;padding:13px 18px;background:#4d226f;color:#fff;text-decoration:none;font-weight:bold">VIEW ADMIN DASHBOARD</a></p><p style="font-size:12px;color:#62596b">Private notification for Weslaco Venom leadership.</p></div></div>`;
    const response = await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':idempotencyKey},body:JSON.stringify({from:process.env.EMAIL_FROM,to:recipients,subject:'TEST — Weslaco Venom New Athlete Registration',html}),signal:AbortSignal.timeout(10000)});
    if (!response.ok) { console.error('VENOM_TEST_REJECTED',response.status); return reply(502,{accepted:false}); }
    const result = await response.json();
    if(!result.id) throw Error('No email acceptance ID');
    console.info('VENOM_TEST_ACCEPTED',result.id);
    return reply(200,{accepted:true});
  } catch (err) {
    console.error('VENOM_TEST_FAILED',err.message);
    return reply(503,{accepted:false});
  }
};
