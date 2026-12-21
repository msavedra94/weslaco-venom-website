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
   keys.push(options.headers['Idempotency-Key']);
   return new Response(JSON.stringify({data:[{id:'fake-id'}]}));
  }
  throw Error('Unexpected network request');
 };
 const request=(body,auth=true)=>handler({httpMethod:'POST',headers:auth?{authorization:'Bearer fake'}:{},body:JSON.stringify(body)});
 const d={division,channel:'email',subject:'News',message:'Hello <test>'};
 assert.equal((await request({...d,action:'preview'},false)).statusCode,401);
 admin=false;assert.equal((await request({...d,action:'preview'})).statusCode,403);admin=true;
 const preview=JSON.parse((await request({...d,action:'preview'})).body);
 assert.equal(preview.emailCount,1);assert.equal(preview.emailEnabled,false);assert.equal(calls,0);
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
