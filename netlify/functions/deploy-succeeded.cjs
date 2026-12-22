// Expiring one-time owner-authorized capacity update.
const { db, reply } = require('./_shared.cjs');
exports.handler = async (event) => {
  if (Date.now() > Date.parse("2026-12-22T23:15:45.120Z")) return reply(410,{expired:true});
  try {
    const envelope=JSON.parse(event.body||'{}');
    const deployment=envelope.payload||envelope.deploy||envelope;
    if ((deployment.context&&deployment.context!=='production')||(deployment.branch&&deployment.branch!=='main')) return reply(403,{skipped:true});
    const divisions=await db('venom_divisions',{query:'?select=id,name,season,capacity,active&active=eq.true'});
    const matches=divisions.filter(d=>/^winter\b/i.test(d.season)&&/\b6U\b/i.test(d.name)&&/9\s*v\s*9/i.test(d.name));
    if(matches.length!==1) return reply(409,{error:'Expected one active winter 6U 9v9 division'});
    const d=matches[0];
    if(d.capacity===16) return reply(200,{capacity:16,alreadyUpdated:true});
    if(d.capacity!==15) return reply(409,{error:'Expected capacity 15'});
    const updated=await db('venom_divisions',{method:'PATCH',query:'?id=eq.'+encodeURIComponent(d.id)+'&capacity=eq.15&active=eq.true&select=id,capacity',prefer:'return=representation',body:{capacity:16}});
    if(updated?.length!==1||updated[0].capacity!==16) return reply(409,{error:'Capacity changed concurrently'});
    console.info('VENOM_WINTER_6U_CAPACITY_UPDATED_TO_16');
    return reply(200,{capacity:16});
  } catch(e) {console.error('Capacity update failed',e.message);return reply(503,{error:'Capacity update failed'});}
};
