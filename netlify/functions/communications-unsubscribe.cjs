const {db}=require('./_shared.cjs');
const {rows,email,unsubscribeCode,equal}=require('./_communications.cjs');
function page(statusCode,content){
  return {statusCode,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"},body:'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Venom email preferences</title><main><h1>Weslaco Venom email preferences</h1>'+content+'</main></html>'};
}
exports.handler=async event=>{
  if(!['GET','POST'].includes(event.httpMethod))return page(405,'<p>Method not allowed.</p>');
  const code=event.httpMethod==='POST'?new URLSearchParams(event.body||'').get('code'):event.queryStringParameters?.code;
  if(!/^[0-9a-f]{64}$/.test(code||''))return page(400,'<p>Invalid preference link.</p>');
  if(event.httpMethod==='GET')return page(200,'<p>Stop receiving registration announcements and reminder emails? Your reservation will not change.</p><form method="post" action="/.netlify/functions/communications-unsubscribe"><input type="hidden" name="code" value="'+code+'"><button type="submit">Unsubscribe</button></form>');
  try{
    const matching=(await rows()).filter(r=>email(r.guardian_email)&&equal(code,unsubscribeCode(email(r.guardian_email))));
    for(let i=0;i<matching.length;i+=100){
      const ids=matching.slice(i,i+100).map(r=>r.id);
      await db('venom_reservations',{method:'PATCH',query:'?id=in.('+ids.map(encodeURIComponent).join(',')+')',body:{reminders_disabled:true}});
    }
    return page(200,'<p>You will no longer receive these announcements. Your registration remains unchanged.</p>');
  }catch{return page(503,'<p>Unable to save your preference. Please contact Weslaco Venom.</p>');}
};
