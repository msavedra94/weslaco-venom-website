const test=require('node:test'),assert=require('node:assert/strict');
process.env.SUPABASE_URL='https://example.invalid';
process.env.SUPABASE_SECRET_KEY='fake-test-secret';
process.env.SUPABASE_PUBLISHABLE_KEY='fake-public';
process.env.RESEND_API_KEY='fake-resend';
process.env.EMAIL_FROM='Venom <test@example.invalid>';
delete process.env.COMMUNICATIONS_EMAIL_ENABLED;
const {audience,phone,draft,previewToken,validPreview}=require('../netlify/functions/_communications.cjs');
const {handler}=require('../netlify/functions/communications.cjs');
const division='12345678-1234-1234-1234-123456789012';
const records=[
 {id:'1',division_id:division,status:'paid',guardian_email:' Parent@example.com ',guardian_phone:"'+19565551234"},
 {id:'2',division_id:division,status:'reserved',guardian_email:'parent@example.com',guardian_phone:'(956) 555-1234'},
 {id:'3',division_id:division,status:'reserved',guardian_email:'stop@example.com'},
 {id:'4',division_id:'elsewhere',status:'cancelled',guardian_email:'stop@example.com',reminders_disabled:true},
 {id:'5',division_id:division,status:'cancelled',guardian_email:'cancel@example.com'},
 {id:'6',division_id:division,status:'expired',guardian_email:'expired@example.com'},
 {id:'7',division_id:division,status:'reserved',guardian_email:'bad email',guardian_phone:'bad phone'},
 {id:'8',division_id:'elsewhere',status:'reserved',guardian_email:'other@example.com'}
];
test('deduplicates, filters and suppresses across divisions',()=>{
 const a=audience(records,division);
 assert.deepEqual(a.emails,['parent@example.com']);
 assert.deepEqual(a.phones,['+19565551234']);
 assert.equal(a.optedOut,1);assert.equal(a.invalidEmail,1);
 assert.equal(a.emailCovered,2);assert.equal(a.duplicateEmailRows,1);
 assert.deepEqual(a.duplicateGroups,[{email:'parent@example.com',ids:['1','2']}]);
 assert.deepEqual(a.excludedEmailRows,[{id:'3',email:'stop@example.com',reason:'cancelled_history'},{id:'7',email:'',reason:'invalid_email'}]);
 const activeFlag=audience([...records,{id:'9',division_id:'elsewhere',status:'reserved',guardian_email:'stop@example.com',reminders_disabled:true}],division);
 assert.equal(activeFlag.excludedEmailRows[0].reason,'active_preference');
 assert.deepEqual(audience(records,'').emails,['other@example.com','parent@example.com']);
 assert.equal(phone('123'),'');
});
test('preview tokens bind admin, message, audience, expiry',()=>{
 const d=draft({channel:'email',division,subject:'Announcement',message:'Hello'});
 const a=audience(records,division),token=previewToken('admin',d,a,Date.now()+300000);
 assert.ok(validPreview(token,'admin',d,a));
 assert.equal(validPreview(token,'different',d,a),false);
 assert.equal(validPreview(token,'admin',{...d,message:'Changed'},a),false);
 assert.equal(validPreview(token,'admin',d,{...a,emails:[]}),false);
 assert.equal(validPreview(token,'admin',d,a,Date.now()+600001),false);
});
test('endpoint auth, preview, live switch, SMS rejection and mocked send',async()=>{
 let calls=0,admin=true,contacts=records,keys=[];
 global.fetch=async(url,options)=>{
  if(url.endsWith('/auth/v1/user'))return new Response(JSON.stringify({id:'admin'}));
  if(url.includes('/venom_admins'))return new Response(JSON.stringify(admin?[{user_id:'admin'}]:[]));
  if(url.includes('/venom_reservations'))return new Response(JSON.stringify(contacts));
  if(url==='https://api.resend.com/emails/batch'){
   calls++;const payload=JSON.parse(options.body);
   assert.equal(payload.length,1);assert.deepEqual(payload[0].to,['parent@example.com']);
   assert.match(payload[0].html,/Unsubscribe/);assert.match(payload[0].html,/&lt;test&gt;/);
   assert.match(payload[0].html,/<img src="https:\/\/weslacovenom\.com\/assets\/weslaco-venom-email-logo\.jpg" alt="Weslaco Venom Football"/);
   assert.ok(payload[0].html.indexOf('Hello &lt;test&gt;')<payload[0].html.indexOf('Built Different'));
   assert.ok(payload[0].html.indexOf('Built Different')<payload[0].html.indexOf('<img'));
   assert.ok(payload[0].html.indexOf('<img')<payload[0].html.indexOf('Unsubscribe from announcements'));
   assert.match(payload[0].html,/href="https:\/\/weslacovenom\.com"/);
   assert.match(payload[0].text,/Weslaco Venom Football\nBuilt Different\nhttps:\/\/weslacovenom\.com/);
   assert.match(payload[0].text,/Hello <test>/);
   assert.ok(payload[0].html.includes('<strong>PLEASE SELECT THE CORRECT REGISTRATION LINK FOR YOUR ATHLETE:</strong>'));
   assert.ok(payload[0].html.includes('<strong>9v9, 7v7 &amp; Battle of the Bigs (Big Man Challenge):</strong>'));
   assert.ok(payload[0].html.includes('<strong>Girls 5v5 Flag Football:</strong>'));
   assert.ok(!payload[0].text.includes('<strong>'));
   assert.match(payload[0].html,/<a href="https:\/\/www\.texasports\.info\/clubs\/texa-football-new\/forms\/rgv_football_registration_7v7_bob"[^>]*>https:\/\/www\.texasports\.info\/clubs\/texa-football-new\/forms\/rgv_football_registration_7v7_bob<\/a>/);
   assert.ok(payload[0].text.includes('https://www.texasports.info/clubs/texa-football-new/forms/rgv_football_registration_7v7_bob'));
   assert.ok(payload[0].html.includes('<a href="https://www.texasports.info/clubs/texa-football-new/forms/G5v5_football_registration_rgv"'));
   assert.ok(payload[0].html.includes('>https://www.texasports.info/clubs/texa-football-new/forms/G5v5_football_registration_rgv</a>'));
   assert.ok(payload[0].text.includes('https://www.texasports.info/clubs/texa-football-new/forms/G5v5_football_registration_rgv'));
   assert.ok(!payload[0].html.includes('weslacovenom.com/texasports/'));
   assert.ok(!payload[0].text.includes('weslacovenom.com/texasports/'));
   assert.match(payload[0].text,/Unsubscribe from announcements/);
   keys.push(options.headers['Idempotency-Key']);
   return new Response(JSON.stringify({data:[{id:'fake-id'}]}));
  }
  throw Error('Unexpected network request');
 };
 const request=(body,auth=true)=>handler({httpMethod:'POST',headers:auth?{authorization:'Bearer fake'}:{},body:JSON.stringify(body)});
 const d={division,channel:'email',subject:'News',message:'Hello <test>\n\nPLEASE SELECT THE CORRECT REGISTRATION LINK FOR YOUR ATHLETE:\n\n9v9, 7v7 & Battle of the Bigs (Big Man Challenge):\nhttps://www.texasports.info/clubs/texa-football-new/forms/rgv_football_registration_7v7_bob\n\nGirls 5v5 Flag Football:\nhttps://www.texasports.info/clubs/texa-football-new/forms/G5v5_football_registration_rgv'};
 assert.equal((await request({...d,action:'preview'},false)).statusCode,401);
 admin=false;assert.equal((await request({...d,action:'preview'})).statusCode,403);admin=true;
 const preview=JSON.parse((await request({...d,action:'preview'})).body);
 assert.equal(preview.emailCount,1);assert.equal(preview.emailEnabled,false);assert.equal(calls,0);
 assert.equal(preview.emailCovered,2);assert.equal(preview.duplicateEmailRows,1);assert.equal(preview.excludedEmailRows.length,2);assert.deepEqual(preview.duplicateGroups,[{email:'parent@example.com',ids:['1','2']}]);
 const send={...d,action:'send',token:preview.token,confirm:'SEND'};
 assert.equal((await request(send)).statusCode,409);assert.equal(calls,0);
 process.env.COMMUNICATIONS_EMAIL_ENABLED='true';
 assert.equal((await request({...send,confirm:''})).statusCode,409);
 assert.equal((await request({...send,channel:'sms'})).statusCode,409);
 contacts=[...records,{id:'9',division_id:division,status:'paid',guardian_email:'new@example.com'}];
 assert.equal((await request(send)).statusCode,409);assert.equal(calls,0);
 contacts=records;
 assert.equal((await request(send)).statusCode,200);
 assert.equal((await request(send)).statusCode,200);
 assert.equal(keys[0],keys[1]);assert.equal(calls,2); // mock provider only; same idempotency key
 delete process.env.COMMUNICATIONS_EMAIL_ENABLED;
});
test('Twilio STOP webhook rejects unsigned requests and stores verified opt-out without sending',async()=>{
 const crypto=require('node:crypto');
 const webhook=require('../netlify/functions/twilio-opt-out.cjs').handler;
 Object.assign(process.env,{TWILIO_AUTH_TOKEN:'fake-secret',TWILIO_ACCOUNT_SID:'ACtest',TWILIO_MESSAGING_SERVICE_SID:'MGtest',TWILIO_OPT_OUT_WEBHOOK_URL:'https://example.invalid/stop'});
 const form={AccountSid:'ACtest',MessagingServiceSid:'MGtest',From:'+19565551234',OptOutType:'STOP'};
 const body=new URLSearchParams(form).toString();
 const signature=crypto.createHmac('sha1','fake-secret').update('https://example.invalid/stop'+Object.keys(form).sort().map(k=>k+form[k]).join('')).digest('base64');
 let writes=0;
 global.fetch=async(url,options)=>{
  assert.match(url,/venom_sms_preferences/);assert.equal(options.method,'POST');
  const data=JSON.parse(options.body);assert.equal(data.phone,'+19565551234');assert.ok(data.opted_out_at);writes++;
  return new Response('',{status:201});
 };
 assert.equal((await webhook({httpMethod:'POST',body,headers:{}})).statusCode,403);assert.equal(writes,0);
 assert.equal((await webhook({httpMethod:'POST',body,headers:{'x-twilio-signature':signature}})).statusCode,200);assert.equal(writes,1);
});
test('SMS delivery only for consented contacts, claims prevent repeats, and mocked send includes STOP',async()=>{
 const sms=require('../netlify/functions/_sms.cjs');
 const account='AC'+'1'.repeat(32),service='MG'+'2'.repeat(32);
 Object.assign(process.env,{TWILIO_ACCOUNT_SID:account,TWILIO_MESSAGING_SERVICE_SID:service,TWILIO_AUTH_TOKEN:'fake-secret',TWILIO_OPT_IN_NUMBER:'+19565551234',TWILIO_OPT_OUT_WEBHOOK_URL:'https://example.invalid/stop',COMMUNICATIONS_SMS_READY:'true'});
 delete process.env.COMMUNICATIONS_SMS_ENABLED;
 const to='+19565554321',other='+19565554322',claims=new Set();let sends=0;
 global.fetch=async(url,options)=>{
  if(url.includes('venom_sms_preferences'))return new Response(JSON.stringify([{phone:to,consent_at:'2026-12-21',consent_source:'test',consent_notice:'notice',opted_out_at:null}]));
  if(url.includes('venom_sms_delivery_claims')){
   if(options.method==='PATCH')return new Response('',{status:200});
   const claim=JSON.parse(options.body);const key=claim.campaign+claim.phone;
   if(claims.has(key))return new Response('[]');
   claims.add(key);return new Response(JSON.stringify([{phone:claim.phone}]));
  }
  if(url.startsWith('https://api.twilio.com/')){
   sends++;assert.equal(options.body.get('To'),to);assert.equal(options.body.get('MessagingServiceSid'),service);
   assert.match(options.body.get('Body'),/Reply STOP/);
   return new Response(JSON.stringify({sid:'SM'+'a'.repeat(32)}));
  }
  throw Error('Unexpected request');
 };
 assert.deepEqual(await sms.eligible([to,other]),[to]);
 await assert.rejects(()=>sms.sendChunk({message:'Test'},[to],0),/disabled/);
 process.env.COMMUNICATIONS_SMS_ENABLED='true';
 assert.equal((await sms.sendChunk({message:'Test'},[to,other],0)).accepted,1);
 assert.equal((await sms.sendChunk({message:'Test'},[to,other],0)).accepted,0);
 assert.equal(sends,1);
 delete process.env.COMMUNICATIONS_SMS_ENABLED;
 delete process.env.COMMUNICATIONS_SMS_READY;
});
test('signed VENOM keyword records first consent; bare START does not',async()=>{
 const crypto=require('node:crypto');
 const webhook=require('../netlify/functions/twilio-opt-out.cjs').handler;
 const account='AC'+'1'.repeat(32),service='MG'+'2'.repeat(32);
 const url='https://example.invalid/stop';
 Object.assign(process.env,{TWILIO_ACCOUNT_SID:account,TWILIO_MESSAGING_SERVICE_SID:service,TWILIO_AUTH_TOKEN:'fake-secret',TWILIO_OPT_IN_NUMBER:'+19565551234',TWILIO_OPT_OUT_WEBHOOK_URL:url,COMMUNICATIONS_SMS_READY:'true'});
 let writes=0;
 global.fetch=async(url,options)=>{
  assert.match(url,/rpc\/venom_sms_first_opt_in/);
  const data=JSON.parse(options.body);assert.match(data.p_notice,/Consent is optional/);assert.match(data.p_source,/VENOM/);writes++;
  return new Response('',{status:200});
 };
 const request=async Body=>{
  const form={AccountSid:account,MessagingServiceSid:service,From:'+19565554321',To:'+19565551234',OptOutType:'START',MessageSid:'SM'+'a'.repeat(32),Body};
  const signature=crypto.createHmac('sha1','fake-secret').update(url+Object.keys(form).sort().map(k=>k+form[k]).join('')).digest('base64');
  return webhook({httpMethod:'POST',body:new URLSearchParams(form).toString(),headers:{'x-twilio-signature':signature}});
 };
 assert.equal((await request('START')).statusCode,200);assert.equal(writes,0);
 assert.equal((await request('VENOM')).statusCode,200);assert.equal(writes,1);
 delete process.env.COMMUNICATIONS_SMS_READY;
});

test('individual email selects one eligible active registration; cancellation and opt-outs fail closed',async()=>{
 const id='abcdef12-1234-1234-1234-123456789012',other='abcdef13-1234-1234-1234-123456789012';
 let contacts=[{id,division_id:division,status:'paid',guardian_email:'chosen@example.com'}, {id:other,division_id:division,status:'reserved',guardian_email:'other@example.com'}];
 assert.deepEqual(audience(contacts,division,id).emails,['chosen@example.com']);
 assert.deepEqual(audience(contacts,'',other).emails,['other@example.com']);
 assert.throws(()=>draft({scope:'individual',recipient:'',channel:'email',subject:'News',message:'Hello'}));
 assert.throws(()=>draft({scope:'individual',recipient:id,channel:'sms',message:'Hello'}));
 assert.throws(()=>draft({scope:'bulk',recipient:id,channel:'email',subject:'News',message:'Hello'}));
 let sends=0;
 global.fetch=async(url,options)=>{
  if(url.endsWith('/auth/v1/user'))return new Response(JSON.stringify({id:'admin'}));
  if(url.includes('/venom_admins'))return new Response(JSON.stringify([{user_id:'admin'}]));
  if(url.includes('/venom_reservations'))return new Response(JSON.stringify(contacts));
  if(url==='https://api.resend.com/emails/batch'){sends++;const data=JSON.parse(options.body);assert.equal(data.length,1);assert.deepEqual(data[0].to,['chosen@example.com']);return new Response(JSON.stringify({data:[{id:'fake-id'}]}));}
  throw Error('Unexpected URL');
 };
 process.env.COMMUNICATIONS_EMAIL_ENABLED='true';
 const request=body=>handler({httpMethod:'POST',headers:{authorization:'Bearer fake'},body:JSON.stringify(body)});
 const d={division,scope:'individual',recipient:id,channel:'email',subject:'Individual update',message:'Hello'};
 const preview=JSON.parse((await request({...d,action:'preview'})).body);assert.equal(preview.emailCount,1);assert.equal(preview.individualEmail,'chosen@example.com');assert.equal(sends,0);
 const send={...d,action:'send',confirm:'SEND',token:preview.token};
 assert.equal((await request({...send,recipient:other})).statusCode,409);
 contacts[0].status='cancelled';assert.equal((await request(send)).statusCode,409);assert.equal(sends,0);
 contacts[0].status='paid';contacts[0].reminders_disabled=true;assert.equal((await request(send)).statusCode,409);assert.equal(sends,0);
 contacts[0].reminders_disabled=false;assert.equal((await request(send)).statusCode,200);assert.equal(sends,1);
 delete process.env.COMMUNICATIONS_EMAIL_ENABLED;
});

test('legacy canceled sibling blocks email until explicit confirmed re-consent; no provider send on restore',async()=>{
 const id='abcdef12-1234-1234-1234-123456789012',old='abcdef13-1234-1234-1234-123456789012';
 const contacts=[{id,division_id:division,status:'paid',guardian_email:'guardian@example.com',reminders_disabled:false},{id:old,division_id:division,status:'cancelled',guardian_email:'guardian@example.com',reminders_disabled:true}];
 let patches=0,sends=0;
 global.fetch=async(url,options)=>{
  if(url.endsWith('/auth/v1/user'))return new Response(JSON.stringify({id:'admin'}));
  if(url.includes('/venom_admins'))return new Response(JSON.stringify([{user_id:'admin'}]));
  if(url.includes('/venom_reservations')){
   if(options.method==='PATCH'){patches++;assert.match(url,new RegExp(old));assert.doesNotMatch(url,new RegExp(id));assert.deepEqual(JSON.parse(options.body),{reminders_disabled:false});contacts[1].reminders_disabled=false;return new Response('',{status:200});}
   return new Response(JSON.stringify(contacts));
  }
  if(url.includes('resend.com')){sends++;throw Error('Must not send');}
  throw Error('Unexpected URL');
 };
 const request=body=>handler({httpMethod:'POST',headers:{authorization:'Bearer fake'},body:JSON.stringify(body)});
 const d={division,scope:'individual',recipient:id,channel:'email',subject:'News',message:'Hello'};
 const preview=JSON.parse((await request({...d,action:'preview'})).body);assert.equal(preview.emailCount,0);assert.equal(preview.canRestoreEmail,true);assert.equal(preview.legacyBlocked,true);
 const restore={...d,action:'restore_email',token:preview.token,confirm:'PARENT CONSENTED'};
 assert.equal((await request({...restore,confirm:'SEND'})).statusCode,409);assert.equal(patches,0);
 assert.equal((await request(restore)).statusCode,200);assert.equal(patches,1);assert.equal(sends,0);assert.equal(contacts[1].status,'cancelled');
 const after=JSON.parse((await request({...d,action:'preview'})).body);assert.equal(after.emailCount,1);assert.equal(after.canRestoreEmail,false);
});


test('dashboard preview places the branded signature after the message and outside SMS-only mode',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../admin.html'),'utf8');
 assert.ok(html.indexOf('id="commText"')<html.indexOf('id="commSignature"'));
 assert.ok(html.indexOf('id="commSignature"')<html.indexOf('src="/assets/weslaco-venom-email-logo.jpg"'));
 assert.ok(html.includes("comm('commSignature').classList.toggle('hidden',draft.channel==='sms')"));
});





test('admin email edit validates access, targets one active record and preserves existing opt-outs',async()=>{
 const editHandler=require('../netlify/functions/admin-actions.cjs').handler;
 const id='12345678-1234-1234-1234-123456789001', sibling='12345678-1234-1234-1234-123456789002';
 let admin=true,patches=0,conflict=false;
 const contacts=[
 {id,status:'reserved',guardian_email:'typo@example.coma',reminders_disabled:false},
 {id:sibling,status:'cancelled',guardian_email:'typo@example.coma',reminders_disabled:true}
 ];
 global.fetch=async(url,options={})=>{
  if(url.endsWith('/auth/v1/user'))return new Response(JSON.stringify({id:'admin'}));
  if(url.includes('/venom_admins'))return new Response(JSON.stringify(admin?[{user_id:'admin'}]:[]));
  if(url.includes('/venom_reservations')){
   if(options.method!=='PATCH')return new Response(JSON.stringify(contacts));
   patches++;
   const q=new URL(url).searchParams;
   assert.equal(q.get('id'),'eq.'+id);
   assert.equal(q.get('status'),'in.(paid,reserved)');
   assert.equal(q.get('guardian_email'),'in.("typo@example.coma")');
   assert.equal(q.get('reminders_disabled'),'eq.false');
   const body=JSON.parse(options.body);
   assert.deepEqual(body,{guardian_email:'correct@example.com',reminders_disabled:true});
   if(conflict)return new Response('[]');
   Object.assign(contacts[0],body);
   return new Response(JSON.stringify([contacts[0]]));
  }
  throw Error('Unexpected network request');
 };
 const request=(body,auth=true)=>editHandler({httpMethod:'POST',headers:auth?{authorization:'Bearer fake'}:{},body:JSON.stringify(body)});
 const draft={action:'edit_email',id,guardian_email:' Correct@Example.com ',expected_email:'typo@example.coma',confirm:'EDIT EMAIL'};
 assert.equal((await request(draft,false)).statusCode,401);
 admin=false;assert.equal((await request(draft)).statusCode,403);admin=true;
 assert.equal((await request({...draft,guardian_email:'invalid'})).statusCode,400);
 assert.equal((await request({...draft,confirm:''})).statusCode,400);
 assert.equal((await request({...draft,expected_email:'old@example.com'})).statusCode,409);
 assert.equal((await request({...draft,id:sibling})).statusCode,409);
 assert.equal(patches,0);
 conflict=true;assert.equal((await request(draft)).statusCode,409);
 conflict=false;assert.equal((await request(draft)).statusCode,200);
 assert.equal(contacts[0].guardian_email,'correct@example.com');
 assert.equal(contacts[0].reminders_disabled,true);
 assert.equal(contacts[0].status,'reserved');
 assert.equal(contacts[1].guardian_email,'typo@example.coma');
 assert.equal(contacts[1].status,'cancelled');
 assert.deepEqual(audience(contacts,'').emails,[]);
});

test('correcting a non-opted-out email updates only the address and makes it available for announcements',async()=>{
 const editHandler=require('../netlify/functions/admin-actions.cjs').handler;
 const id='12345678-1234-1234-1234-123456789003';
 const contact={id,status:'paid',guardian_email:'wrong@example.com',reminders_disabled:false};
 global.fetch=async(url,options={})=>{
  if(url.endsWith('/auth/v1/user'))return new Response(JSON.stringify({id:'admin'}));
  if(url.includes('/venom_admins'))return new Response(JSON.stringify([{user_id:'admin'}]));
  if(url.includes('/venom_reservations')){
   if(options.method!=='PATCH')return new Response(JSON.stringify([contact]));
   assert.deepEqual(JSON.parse(options.body),{guardian_email:'right@example.com'});
   Object.assign(contact,JSON.parse(options.body));
   return new Response(JSON.stringify([contact]));
  }
  throw Error('Unexpected network request');
 };
 const result=await editHandler({httpMethod:'POST',headers:{authorization:'Bearer fake'},body:JSON.stringify({action:'edit_email',id,guardian_email:'right@example.com',expected_email:'wrong@example.com',confirm:'EDIT EMAIL'})});
 assert.equal(result.statusCode,200);
 assert.equal(contact.status,'paid');
 assert.equal(contact.reminders_disabled,false);
 assert.deepEqual(audience([contact],'').emails,['right@example.com']);
});





test('verified cancellation-only inclusion is temporary, scoped, and never overrides an active or expired opt-out',()=>{
 const chosen=['stop@example.com'];
 const a=audience(records,division,'',chosen);
 assert.deepEqual(a.emails,['parent@example.com','stop@example.com']);
 assert.deepEqual(a.historicalIncludedEmails,chosen);
 assert.equal(a.active,4);
 assert.equal(a.optedOut,0);
 assert.equal(records[3].reminders_disabled,true);
 for(const status of ['paid','reserved','expired']){
  const flagged=[...records,{id:'9',division_id:'elsewhere',status,guardian_email:'stop@example.com',reminders_disabled:true}];
  const r=audience(flagged,division,'',chosen);
  assert.deepEqual(r.emails,['parent@example.com']);assert.deepEqual(r.historicalIncludedEmails,[]);
 }
 assert.deepEqual(audience(records,division).emails,['parent@example.com']);
 const d=draft({division,channel:'email',subject:'News',message:'Hello',verifiedHistoricalEmails:chosen});
 assert.deepEqual(d.verifiedHistoricalEmails,chosen);
 const token=previewToken('admin',d,a,Date.now()+100000);
 assert.equal(validPreview(token,{user:'admin'},d,a),false);
 assert.ok(validPreview(token,'admin',d,a));
 assert.equal(validPreview(token,'admin',{...d,verifiedHistoricalEmails:[]},a),false);
 assert.throws(()=>draft({channel:'sms',message:'Hello',verifiedHistoricalEmails:chosen}));
});

test('preview can include verified canceled-only contacts but fails closed when a new opt-out appears',async()=>{
 let contacts=records,sends=0;
 global.fetch=async(url,options)=>{
  if(url.endsWith('/auth/v1/user'))return new Response(JSON.stringify({id:'admin'}));
  if(url.includes('/venom_admins'))return new Response(JSON.stringify([{user_id:'admin'}]));
  if(url.includes('/venom_reservations'))return new Response(JSON.stringify(contacts));
  if(url.includes('resend.com')){sends++;throw Error('Must not send');}
  throw Error('Unexpected network');
 };
 const request=body=>handler({httpMethod:'POST',headers:{authorization:'Bearer fake'},body:JSON.stringify(body)});
 const d={division,channel:'email',subject:'News',message:'Hello',verifiedHistoricalEmails:['stop@example.com']};
 const r=await request({...d,action:'preview'});assert.equal(r.statusCode,200);
 const preview=JSON.parse(r.body);assert.equal(preview.emailCount,2);assert.deepEqual(preview.historicalIncludedEmails,['stop@example.com']);
 contacts=records.map(r=>r.id==='3'?{...r,reminders_disabled:true}:r);
 assert.equal((await request({...d,action:'send',confirm:'SEND',token:preview.token})).statusCode,409);
 assert.equal(sends,0);
});
