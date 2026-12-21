const {db}=require('./_shared.cjs');
const {phone,sign}=require('./_communications.cjs');
const NOTICE='Weslaco Venom Football: Text VENOM to subscribe to team registration, practice, game and program announcements. Message frequency varies. Message and data rates may apply. Reply STOP to unsubscribe or HELP for help. Consent is optional and not required to register or purchase.';
function configured(){
 return process.env.COMMUNICATIONS_SMS_READY==='true' &&
 /^AC[0-9a-f]{32}$/i.test(process.env.TWILIO_ACCOUNT_SID||'') &&
 /^MG[0-9a-f]{32}$/i.test(process.env.TWILIO_MESSAGING_SERVICE_SID||'') &&
 !!process.env.TWILIO_AUTH_TOKEN && !!phone(process.env.TWILIO_OPT_IN_NUMBER) &&
 !!process.env.TWILIO_OPT_OUT_WEBHOOK_URL;
}
function enabled(){return configured()&&process.env.COMMUNICATIONS_SMS_ENABLED==='true';}
async function eligible(phones){
 if(!configured()||!phones.length)return [];
 const result=[];
 for(let i=0;i<phones.length;i+=75){
  const list=phones.slice(i,i+75);
  const found=await db('venom_sms_preferences',{query:'?select=phone,consent_at,consent_source,consent_notice,opted_out_at&phone=in.('+list.map(encodeURIComponent).join(',')+')&opted_out_at=is.null&consent_at=not.is.null'});
  if(!Array.isArray(found))throw Error('SMS preferences unavailable');
  for(const r of found)if(list.includes(r.phone)&&r.consent_at&&r.consent_source&&r.consent_notice&&!r.opted_out_at)result.push(r.phone);
 }
 return [...new Set(result)].sort();
}
function textBody(message){return 'Weslaco Venom Football: '+message+'\nReply STOP to opt out. HELP for help.';}
async function sendChunk(d,phones,offset){
 if(!enabled())throw Error('SMS delivery is disabled.');
 const subset=phones.slice(offset,offset+10);
 const body=textBody(d.message);
 const day=new Date().toISOString().slice(0,10);
 // Per-recipient, same-message/day deduplication across filters and administrators.
 const campaign=sign(JSON.stringify(['sms',body,day]));
 const account=process.env.TWILIO_ACCOUNT_SID;
 const auth=Buffer.from(account+':'+process.env.TWILIO_AUTH_TOKEN).toString('base64');
 const current=new Set(await eligible(subset));
 const counts={accepted:0,skipped:0,unknown:0,failed:0};
 await Promise.all(subset.map(async to=>{
  if(!current.has(to)){counts.skipped++;return;}
  // Atomic claim before contacting Twilio. Never retry an uncertain claim automatically.
  const claim=await db('venom_sms_delivery_claims',{method:'POST',query:'?on_conflict=campaign,phone&select=phone',prefer:'resolution=ignore-duplicates,return=representation',body:{campaign,phone:to,state:'claimed'}});
  if(!Array.isArray(claim)||claim.length!==1){counts.skipped++;return;}
  const update=async (state,sid)=>db('venom_sms_delivery_claims',{method:'PATCH',query:'?campaign=eq.'+campaign+'&phone=eq.'+encodeURIComponent(to),body:{state,provider_sid:sid||null}});
  try{
   // Check preference again immediately before delivery.
   if(!(await eligible([to])).includes(to)){await update('skipped');counts.skipped++;return;}
   const response=await fetch('https://api.twilio.com/2010-04-01/Accounts/'+account+'/Messages.json',{
    method:'POST',headers:{Authorization:'Basic '+auth,'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({To:to,MessagingServiceSid:process.env.TWILIO_MESSAGING_SERVICE_SID,Body:body}),signal:AbortSignal.timeout(7000)});
   if(!response.ok){await update('failed');counts.failed++;return;}
   const result=await response.json();
   if(!/^SM[0-9a-f]{32}$/i.test(result.sid||''))throw Error('Unconfirmed provider result');
   await update('accepted',result.sid);counts.accepted++;
  }catch{counts.unknown++;try{await update('unknown');}catch{}}
 }));
 return {...counts,nextOffset:offset+subset.length,total:phones.length};
}
module.exports={NOTICE,configured,enabled,eligible,textBody,sendChunk};
