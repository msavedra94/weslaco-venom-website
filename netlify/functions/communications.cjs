const {reply,escapeHtml,db}=require('./_shared.cjs');
const sms=require('./_sms.cjs');
const {rows,audience,verifyAdmin,draft,sign,previewToken,validPreview,unsubscribeCode}=require('./_communications.cjs');
const live=()=>process.env.COMMUNICATIONS_EMAIL_ENABLED==='true'&&!!process.env.RESEND_API_KEY&&!!process.env.EMAIL_FROM;
const base='https://weslacovenom.com/.netlify/functions/communications-unsubscribe';
const registrationUrls=new Set(['https://www.texasports.info/clubs/texa-football-new/forms/rgv_football_registration_7v7_bob','https://www.texasports.info/clubs/texa-football-new/forms/G5v5_football_registration_rgv']);
const registrationHeadings=new Set(["PLEASE SELECT THE CORRECT REGISTRATION LINK FOR YOUR ATHLETE:", "9v9, 7v7 & Battle of the Bigs (Big Man Challenge):", "Girls 5v5 Flag Football:"]);
function renderMessage(message){
  return message.split('\n').map(line=>registrationUrls.has(line.trim())
    ? '<a href="'+line.trim()+'" style="color:#4b176d;text-decoration:underline;overflow-wrap:anywhere">'+line.trim()+'</a>'
    : registrationHeadings.has(line.trim()) ? '<strong>'+escapeHtml(line)+'</strong>' : escapeHtml(line)).join('\n');
}
exports.handler=async event=>{
  if(event.httpMethod!=='POST')return reply(405,{error:'Method not allowed'});
  try{
    const auth=await verifyAdmin(event);
    if(!auth.user)return reply(auth.code,{error:'Administrator login required.'});
    let input,d;
    try{input=JSON.parse(event.body||'{}');d=draft(input);}catch(e){return reply(400,{error:e instanceof SyntaxError?'Invalid request.':e.message});}
    if(!['preview','send','restore_email'].includes(input.action))return reply(400,{error:'Invalid action.'});
    const contacts=await rows();
    const a=audience(contacts,d.division,d.recipient,d.verifiedHistoricalEmails);
    if(a.historicalIncludedEmails.length!==d.verifiedHistoricalEmails.length)return reply(409,{error:'Historical cancellation eligibility changed. Reload the draft and review these contacts again.'});
    a.smsPhones=d.channel==='email'?[]:await sms.eligible(a.phones);
    if(input.action==='preview'){
      return reply(200,{
        active:a.active,emailCount:a.emails.length,phoneCount:a.phones.length,individualEmail:d.scope==='individual'&&a.emails.length===1?a.emails[0]:null,
        invalidEmail:a.invalidEmail,optedOut:a.optedOut,invalidPhone:a.invalidPhone,
        emailCovered:a.emailCovered,duplicateEmailRows:a.duplicateEmailRows,excludedEmailRows:d.channel==='sms'?[]:a.excludedEmailRows,duplicateGroups:d.channel==='sms'?[]:a.duplicateGroups,historicalIncludedEmails:a.historicalIncludedEmails,
        canRestoreEmail:d.scope==='individual'&&a.active===1&&!!a.selectedEmail&&a.optedOut===1&&a.blockedIds.length>0,
        legacyBlocked:a.legacyBlocked,blockedEmail:d.scope==='individual'&&a.optedOut===1?a.selectedEmail:null,
        smsEligible:a.smsPhones.length,smsEnabled:sms.enabled(),emailEnabled:live(),maxBatch:100,
        token:previewToken(auth.user,d,a,Date.now()+600000)
      });
    }
    if(input.action==='restore_email'){
      if(input.confirm!=='PARENT CONSENTED'||!validPreview(input.token,auth.user,d,a))return reply(409,{error:'Preview expired or preference changed. Preview again before restoring eligibility.'});
      if(d.scope!=='individual'||a.active!==1||!a.selectedEmail||a.optedOut!==1||!a.blockedIds.length)return reply(409,{error:'Select one active, opted-out parent.'});
      // Re-consent applies to that normalized email only; no registration status is changed.
      // The administrator must attest to explicit guardian re-consent before this action.
      for(let i=0;i<a.blockedIds.length;i+=100){
        const ids=a.blockedIds.slice(i,i+100);
        await db('venom_reservations',{method:'PATCH',query:'?id=in.('+ids.map(encodeURIComponent).join(',')+')&reminders_disabled=eq.true',body:{reminders_disabled:false}});
      }
      console.info('Guardian email re-consent attested by admin',auth.user,sign('email-consent:'+a.selectedEmail),new Date().toISOString());
      return reply(200,{message:'Email preference restored. Preview again before sending. No email was sent.'});
    }
    if(input.confirm!=='SEND'||!validPreview(input.token,auth.user,d,a))return reply(409,{error:'Preview expired or recipient list changed. Preview again before sending.'});
    if(d.channel==='both')return reply(409,{error:'Select Email or SMS separately to send.'});
    if(d.channel==='sms'){
      if(!sms.enabled())return reply(409,{error:'Live SMS delivery is disabled. No texts were sent.'});
      if(!a.smsPhones.length||a.smsPhones.length>100)return reply(400,{error:'Select a division with 1 to 100 opted-in numbers.'});
      const offset=input.offset;
      if(!Number.isInteger(offset)||offset<0||offset>=a.smsPhones.length||offset%10!==0)return reply(400,{error:'Invalid batch offset.'});
      return reply(200,await sms.sendChunk(d,a.smsPhones,offset));
    }
    if(!live())return reply(409,{error:'Live communications email is disabled. No message was sent.'});
    if(d.scope==='individual'&&a.emails.length!==1)return reply(409,{error:'The selected parent is no longer eligible to receive this email. Refresh and preview again.'});
    if(!a.emails.length||a.emails.length>100)return reply(400,{error:'Select a division with between 1 and 100 eligible email recipients.'});
    const sender=process.env.EMAIL_FROM;
    const payload=a.emails.map(e=>{
      const link=base+'?code='+unsubscribeCode(e);
      return {from:sender,to:[e],subject:d.subject,text:d.message+'\n\nWeslaco Venom Football\nBuilt Different\nhttps://weslacovenom.com\n\nUnsubscribe from announcements: '+link,
        html:'<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#21172e;background-color:#ffffff;padding:24px">'+
          '<div style="white-space:pre-wrap;overflow-wrap:anywhere">'+renderMessage(d.message)+'</div>'+
          '<div style="margin:24px 0 0;border-top:3px solid #6b219c;padding-top:16px">'+
          '<p style="margin:0;font-weight:bold;color:#4b176d">Weslaco Venom Football</p><p style="margin:0;font-style:italic">Built Different</p>'+
          '<p style="margin:0 0 12px"><a href="https://weslacovenom.com" style="color:#4b176d">weslacovenom.com</a></p>'+
          '<img src="https://weslacovenom.com/assets/weslaco-venom-email-logo.jpg" alt="Weslaco Venom Football" width="180" style="display:block;width:180px;max-width:100%;height:auto;border:0">'+
          '</div><p style="font-size:12px"><a href="'+link+'">Unsubscribe from announcements</a></p></div>'};
    });
    const response=await fetch('https://api.resend.com/emails/batch',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'venom-announcement/'+sign(JSON.stringify([d.subject,d.message,a.emails]))},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
    if(!response.ok)return reply(502,{error:'Resend did not confirm the batch. Do not change the draft; retry the same preview to avoid duplicate sends.'});
    const data=await response.json();
    if(!Array.isArray(data.data)||data.data.length!==a.emails.length)return reply(502,{error:'Delivery acceptance could not be confirmed. Check Resend before retrying.'});
    return reply(200,{accepted:data.data.length,message:'Resend accepted '+data.data.length+' individual emails for processing. Delivery is not guaranteed.'});
  }catch(e){
    console.error('Communications request failed');
    return reply(503,{error:'Communications request could not be completed. If sending, check Resend before retrying.'});
  }
};








