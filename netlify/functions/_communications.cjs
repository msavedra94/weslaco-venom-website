const crypto = require('node:crypto');
const { db } = require('./_shared.cjs');
const SECRET = () => process.env.COMMUNICATIONS_SIGNING_KEY || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
function sign(value) {
  if (!SECRET()) throw Error('Communications signing key unavailable');
  return crypto.createHmac('sha256', SECRET()).update(value).digest('hex');
}
function equal(a,b) {
  return typeof a === 'string' && typeof b === 'string' && a.length === b.length &&
    crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
function email(v) {
  const s = String(v || '').trim().toLowerCase();
  return s.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(s) ? s : '';
}
function phone(v) {
  const s = String(v || '').trim().replace(/^'/,'');
  if (!/^[+\d().\s-]+$/.test(s)) return '';
  let digits = s.replace(/\D/g,'');
  if (digits.length === 10) digits = '1' + digits;
  return /^1[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? '+' + digits : '';
}
async function rows() {
  const result = [];
  for (let offset=0;;offset+=500) {
    const page = await db('venom_reservations', {query:'?select=id,division_id,status,guardian_email,guardian_phone,reminders_disabled&order=id.asc&limit=500&offset='+offset});
    if (!Array.isArray(page)) throw Error('Invalid contact response');
    result.push(...page);
    if (page.length < 500) return result;
    if (offset >= 19500) throw Error('Contact list exceeds safety limit');
  }
}
function audience(reservations, division) {
  // Honor the existing reminder unsubscribe flag across sibling registrations.
  // Cancellation also sets that flag; conservatively suppress those emails too.
  const suppressed = new Set(reservations.filter(r=>r.reminders_disabled===true).map(r=>email(r.guardian_email)).filter(Boolean));
  const active = reservations.filter(r=>['paid','reserved'].includes(r.status)&&(!division||r.division_id===division));
  const emails = new Set(), phones = new Set();
  let invalidEmail=0, optedOut=0, invalidPhone=0;
  for (const r of active) {
    const e=email(r.guardian_email), p=phone(r.guardian_phone);
    if (!e) invalidEmail++;
    else if (suppressed.has(e)) optedOut++;
    else emails.add(e);
    if (!p) invalidPhone++; else phones.add(p);
  }
  return {emails:[...emails].sort(),phones:[...phones].sort(),active:active.length,invalidEmail,optedOut,invalidPhone};
}
async function verifyAdmin(event) {
  const auth=event.headers?.authorization||event.headers?.Authorization||'';
  if (!auth.startsWith('Bearer ') || !process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY) return {code:401};
  const r=await fetch(process.env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY,Authorization:auth}});
  if (!r.ok) return {code:401};
  const u=await r.json();
  if (!u.id) return {code:401};
  const admins=await db('venom_admins',{query:'?select=user_id&user_id=eq.'+encodeURIComponent(u.id)+'&limit=1'});
  return admins?.length===1?{user:u.id}:{code:403};
}
function draft(input) {
  if (!input || typeof input !== 'object' || !['email','sms','both'].includes(input.channel)) throw Error('Select a delivery channel.');
  const division=input.division||'';
  if (typeof division!=='string'||(division&&!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(division))) throw Error('Invalid division.');
  const subject=typeof input.subject==='string'?input.subject.trim():'';
  const message=typeof input.message==='string'?input.message.trim():'';
  if (input.channel!=='sms' && (!subject||subject.length>150||/[\r\n]/.test(subject))) throw Error('Enter a subject (150 characters maximum).');
  if (!message||message.length>4000) throw Error('Enter a message (4,000 characters maximum).');
  if (input.channel!=='email' && message.length>1000) throw Error('SMS drafts must be 1,000 characters or fewer.');
  return {division,channel:input.channel,subject,message};
}
const digest=(d,a)=>sign(JSON.stringify([d,a.emails,a.phones,a.smsPhones||[]]));
function previewToken(user,d,a,expires) {return expires+'.'+sign(JSON.stringify([user,digest(d,a),expires]));}
function validPreview(token,user,d,a,now=Date.now()) {
  if (typeof token!=='string'||!/^\d{13}\.[0-9a-f]{64}$/.test(token)) return false;
  const expires=Number(token.split('.')[0]);
  return expires>=now&&expires<=now+600000&&equal(token,previewToken(user,d,a,expires));
}
function unsubscribeCode(e) {return sign('unsubscribe-email:'+e);}
module.exports={sign,equal,email,phone,rows,audience,verifyAdmin,draft,digest,previewToken,validPreview,unsubscribeCode};
