const {db,reply}=require('./_shared.cjs');
const catalog=require('./apparel-catalog.json');
// Temporary public order pause. Set true only when Venom reopens ordering.
const APPAREL_ORDERS_OPEN=false;

exports.handler=async e=>{try{
if(e.httpMethod!=='POST')return reply(405,{error:'Method not allowed'});
if(!APPAREL_ORDERS_OPEN)return reply(403,{error:'Apparel ordering is temporarily closed.'});

const b=JSON.parse(e.body||'{}');
const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';

const customer=clean(b.customer,120),
email=clean(b.email,180),
phone=clean(b.phone,40);

if(!customer||!/^\S+@\S+\.\S+$/.test(email)||!phone||!['cashapp','zelle'].includes(b.payment_method)||!Array.isArray(b.items)||!b.items.length||b.items.length>40)
return reply(400,{error:'Check contact and cart details'});

let total=0;

const items=b.items.map(i=>{
const p=catalog.find(p=>p.id===i.id);

if(!p||!['Youth','Adult'].includes(i.group)||!(i.group==='Youth'?['XS','S','M','L','XL']:['XS','S','M','L','XL','2XL','3XL']).includes(i.size)||!Number.isInteger(i.qty)||i.qty<1||i.qty>20)
throw Error('Invalid item');

const cents=p[i.group.toLowerCase()]*100;
total+=cents*i.qty;

return {
id:p.id,
name:p.name,
kind:p.kind,
color:p.color,
group:i.group,
size:i.size,
qty:i.qty,
unit_cents:cents
};
});

const rows=await db('venom_apparel_orders',{
method:'POST',
prefer:'return=representation',
body:{
customer,email,phone,items,
total_cents:total,
payment_method:b.payment_method
}
});

return reply(200,{
id:rows[0].id,
total_cents:total
});

}catch(err){
return reply(400,{
error:'Unable to save order. Check details or contact Venom.'
});
}};
