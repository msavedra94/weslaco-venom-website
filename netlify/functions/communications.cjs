const {reply,escapeHtml}=require('./_shared.cjs');
const {rows,audience,verifyAdmin,draft,sign,previewToken,validPreview,unsubscribeCode}=require('./_communications.cjs');
const live=()=>process.env.COMMUNICATIONS_EMAIL_ENABLED==='true'&&!!process.env.RESEND_API_KEY&&!!process.env.EMAIL_FROM;
const base='https://weslacovenom.com/.netlify/functions/communications-unsubscribe';
exports.handler=async event=>{
  if(event.httpMethod!=='POST')return reply(405,{error:'Method not allowed'});
  try{
    const auth=await verifyAdmin(event);
    if(!auth.user)return reply(auth.code,{error:'Administrator login required.'});
    let input,d;
    try{input=JSON.parse(event.body||'{}');d=draft(input);}catch(e){return reply(400,{error:e instanceof SyntaxError?'Invalid request.':e.message});}
    if(!['preview','send'].includes(input.action))return reply(400,{error:'Invalid action.'});
    const a=audience(await rows(),d.division);
    if(input.action==='preview'){
      return reply(200,{
        active:a.active,emailCount:a.emails.length,phoneCount:a.phones.length,
        invalidEmail:a.invalidEmail,optedOut:a.optedOut,invalidPhone:a.invalidPhone,
        smsEligible:0,emailEnabled:live(),maxBatch:100,
        token:previewToken(auth.user,d,a,Date.now()+600000)
      });
    }
    if(d.channel!=='email')return reply(409,{error:'SMS delivery is disabled. Select Email only to send an email announcement.'});
    if(input.confirm!=='SEND'||!validPreview(input.token,auth.user,d,a))return reply(409,{error:'Preview expired or recipient list changed. Preview again before sending.'});
    if(!live())return reply(409,{error:'Live communications email is disabled. No message was sent.'});
    if(!a.emails.length||a.emails.length>100)return reply(400,{error:'Select a division with between 1 and 100 eligible email recipients.'});
    const sender=process.env.EMAIL_FROM;
    const payload=a.emails.map(e=>{
      const link=base+'?code='+unsubscribeCode(e);
      return {from:sender,to:[e],subject:d.subject,text:d.message+'\n\nWeslaco Venom Football\nUnsubscribe from announcements: '+link,
        html:'<div style="white-space:pre-wrap">'+escapeHtml(d.message)+'</div><p>Weslaco Venom Football</p><p><a href="'+link+'">Unsubscribe from announcements</a></p>'};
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
