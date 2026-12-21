// Prep for Twilio Advanced Opt-Out. No outgoing SMS is sent by this endpoint.
const crypto=require('node:crypto');
const {db}=require('./_shared.cjs');
const {phone,equal}=require('./_communications.cjs');
const respond=statusCode=>({statusCode,headers:{'content-type':'text/xml','cache-control':'no-store'},body:'<Response></Response>'});
exports.handler=async event=>{
  if(event.httpMethod!=='POST')return respond(405);
  const secret=process.env.TWILIO_AUTH_TOKEN,url=process.env.TWILIO_OPT_OUT_WEBHOOK_URL,account=process.env.TWILIO_ACCOUNT_SID,service=process.env.TWILIO_MESSAGING_SERVICE_SID;
  if(!secret||!url||!account||!service)return respond(503);
  try{
    const form=new URLSearchParams(event.isBase64Encoded?Buffer.from(event.body||'','base64').toString():event.body||'');
    const keys=[...new Set(form.keys())].sort();
    if(keys.some(k=>form.getAll(k).length!==1))return respond(400);
    const signed=url+keys.map(k=>k+form.get(k)).join('');
    const signature=crypto.createHmac('sha1',secret).update(signed).digest('base64');
    const received=event.headers?.['x-twilio-signature']||event.headers?.['X-Twilio-Signature'];
    if(typeof received!=='string'||! /^[A-Za-z0-9+/=]+$/.test(received)||!equal(signature,received))return respond(403);
    if(form.get('AccountSid')!==account||form.get('MessagingServiceSid')!==service)return respond(403);
    // START never creates consent. A separate documented re-consent flow is required.
    if(form.get('OptOutType')!=='STOP')return respond(200);
    const number=phone(form.get('From'));
    if(!number)return respond(400);
    await db('venom_sms_preferences',{method:'POST',query:'?on_conflict=phone',prefer:'resolution=merge-duplicates',body:{phone:number,opted_out_at:new Date().toISOString()}});
    return respond(200);
  }catch{return respond(503);}
};
