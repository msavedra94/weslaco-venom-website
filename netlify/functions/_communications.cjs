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
function audience(reservations, division, recipient='', verifiedHistoricalEmails=[]) {
  // Honor the existing reminder unsubscribe flag across sibling registrations.
  // Legacy cancellations also set that flag. Keep ambiguous historical flags until explicit re-consent.
  const suppressed = new Set(reservations.filter(r=>r.reminders_disabled===true).map(r=>email(r.guardian_email)).filter(Boolean));
  const activeFlags = new Set(reservations.filter(r=>r.reminders_disabled===true&&['paid','reserved'].includes(r.status)).map(r=>email(r.guardian_email)).filter(Boolean));
  const nonCancelledFlags=new Set(reservations.filter(r=>r.reminders_disabled===true&&r.status!=='cancelled').map(r=>email(r.guardian_email)).filter(Boolean));
  const verified=new Set(verifiedHistoricalEmails),historicalIncluded=new Set();
  const excludedEmailRows=[],eligibleGroups=new Map();
  const active = reservations.filter(r=>['paid','reserved'].includes(r.status)&&(!division||r.division_id===division)&&(!recipient||r.id===recipient));
  const emails = new Set(), phones = new Set();
  let invalidEmail=0, optedOut=0, invalidPhone=0;
  for (const r of active) {
    const e=email(r.guardian_email), p=phone(r.guardian_phone);
    if (!e) {invalidEmail++;excludedEmailRows.push({id:r.id,email:'',reason:'invalid_email'});}
    else if (suppressed.has(e) && !(verified.has(e)&&!nonCancelledFlags.has(e))) {optedOut++;excludedEmailRows.push({id:r.id,email:e,reason:activeFlags.has(e)?'active_preference':nonCancelledFlags.has(e)?'historical_preference':'cancelled_history'});}
    else {if(suppressed.has(e))historicalIncluded.add(e);emails.add(e);if(!eligibleGroups.has(e))eligibleGroups.set(e,[]);eligibleGroups.get(e).push(r.id);}
    if (!p) invalidPhone++; else phones.add(p);
  }
  const selectedEmail=recipient&&active.length===1?email(active[0].guardian_email):'';
  const blockedRows=selectedEmail?reservations.filter(r=>r.reminders_disabled===true&&email(r.guardian_email)===selectedEmail):[];
  return {emails:[...emails].sort(),phones:[...phones].sort(),active:active.length,invalidEmail,optedOut,invalidPhone,excludedEmailRows,historicalIncludedEmails:[...historicalIncluded].sort(),duplicateGroups:[...eligibleGroups].filter(([,ids])=>ids.length>1).map(([email,ids])=>({email,ids})),emailCovered:active.length-invalidEmail-optedOut,duplicateEmailRows:active.length-invalidEmail-optedOut-emails.size,selectedEmail,blockedIds:blockedRows.map(r=>r.id).sort(),legacyBlocked:blockedRows.length>0&&blockedRows.every(r=>!['paid','reserved'].includes(r.status))};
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
  const scope=input.scope===undefined?'bulk':input.scope;
  if(!['bulk','individual'].includes(scope))throw Error('Select a recipient scope.');
  const recipient=input.recipient===undefined?'':input.recipient;
  if(typeof recipient!=='string'||(scope==='individual'&&!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(recipient))||(scope==='bulk'&&recipient))throw Error('Select one active parent.');
  if(scope==='individual'&&input.channel!=='email')throw Error('Individual recipient mode is email only.');
  const rawVerified=input.verifiedHistoricalEmails??[];
  if(!Array.isArray(rawVerified)||rawVerified.length>100||rawVerified.some(e=>typeof e!=='string'||email(e)!==e||!e)||(rawVerified.length&& (scope!=='bulk'||input.channel!=='email')))throw Error('Invalid historical cancellation review.');
  const verifiedHistoricalEmails=[...new Set(rawVerified)].sort();
  const subject=typeof input.subject==='string'?input.subject.trim():'';
  const message=typeof input.message==='string'?input.message.trim():'';
  if (input.channel!=='sms' && (!subject||subject.length>150||/[\r\n]/.test(subject))) throw Error('Enter a subject (150 characters maximum).');
  if (!message||message.length>4000) throw Error('Enter a message (4,000 characters maximum).');
  if (input.channel!=='email' && message.length>1000) throw Error('SMS drafts must be 1,000 characters or fewer.');
  return {division,scope,recipient,channel:input.channel,subject,message,verifiedHistoricalEmails};
}
const digest=(d,a)=>sign(JSON.stringify([d,a.emails,a.phones,a.smsPhones||[],a.selectedEmail||'',a.blockedIds||[]]));
function previewToken(user,d,a,expires) {return expires+'.'+sign(JSON.stringify([user,digest(d,a),expires]));}
function validPreview(token,user,d,a,now=Date.now()) {
  if (typeof token!=='string'||!/^\d{13}\.[0-9a-f]{64}$/.test(token)) return false;
  const expires=Number(token.split('.')[0]);
  return expires>=now&&expires<=now+600000&&equal(token,previewToken(user,d,a,expires));
}
function unsubscribeCode(e) {return sign('unsubscribe-email:'+e);}
module.exports={sign,equal,email,phone,rows,audience,verifyAdmin,draft,digest,previewToken,validPreview,unsubscribeCode};



