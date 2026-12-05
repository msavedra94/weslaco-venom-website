const {db,reply}=require('./_shared.cjs');

exports.handler=async e=>{
try{
const auth=e.headers.authorization||e.headers.Authorization||'';

if(!auth.startsWith('Bearer '))
return reply(401,{error:'Login required'});

const r=await fetch(
process.env.SUPABASE_URL+'/auth/v1/user',{
headers:{
apikey:process.env.SUPABASE_PUBLISHABLE_KEY,
Authorization:auth
}
});

if(!r.ok)
return reply(401,{error:'Invalid login'});

const u=await r.json();

if(!u.id||!process.env.VENOM_APPAREL_ADMIN_EMAIL||
u.email?.toLowerCase()!==process.env.VENOM_APPAREL_ADMIN_EMAIL.toLowerCase())
return reply(403,{error:'Access denied'});

if(e.httpMethod==='GET'){
let all=[],offset=0;

while(true){
const rows=await db('venom_apparel_orders',{
query:'?select=*&order=created_at.desc,id.desc&limit=500&offset='+offset
});

all.push(...rows);
if(rows.length<500)break;
offset+=rows.length;
}

return reply(200,{orders:all});
}

if(e.httpMethod==='POST'){
const b=JSON.parse(e.body);

if(!/^[a-f0-9-]{36}$/i.test(b.id)||
!['pending','paid','fulfilled','cancelled'].includes(b.status))
return reply(400,{error:'Invalid update'});

await db('venom_apparel_orders',{
method:'PATCH',
query:'?id=eq.'+b.id,
body:{status:b.status}
});

return reply(200,{ok:true});
}

return reply(405,{error:'Method not allowed'});

}catch{
return reply(500,{error:'Apparel service unavailable'});
}
};
