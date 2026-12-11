'use strict';
function summarizeBuyer(buyer,matches){
  const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
  const history=matches.filter(m=>m.buyer_id===buyer.id&&m.counterparty_type==='buyer').flatMap(m=>{
    const rows=[];
    const material=stamp(m.material_sent_at);
    const vip=stamp(m.vip_email_sent_at);
    if(material)rows.push({businessId:m.business_id,kind:m.material_type||'חומר שנשלח',date:material});
    if(vip)rows.push({businessId:m.business_id,kind:'דיוור VIP',date:vip});
    return rows;
  }).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  return {id:buyer.id,name:buyer.full_name||[buyer.first_name,buyer.last_name].filter(Boolean).join(' ')||'ללא שם',agreement:buyer.agreement_status==='יש הסכם חתום'||buyer.agreement_signed===true,history,last:history[0]?.date??null,vip:history.find(r=>r.kind==='דיוור VIP')?.date??null,material:history.find(r=>r.kind!=='דיוור VIP')?.date??null};
}
if(typeof module==='object'&&module.exports)module.exports={summarizeBuyer};
if(typeof window==='object')window.BSDControlBuyerSummary={summarizeBuyer};
