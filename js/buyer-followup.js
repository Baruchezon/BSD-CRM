(function(root){
  'use strict';
  const sentStatuses=new Set(['מידע ראשוני נשלח','תקציר נשלח','חומרים מלאים נשלחו']);

  // Match creation, interest, agreement and meeting dates are not send dates.
  function transfers(id,matches,distributions){
    const byBusiness=new Map();
    function add(row,at){
      if(!row.business_id||row.buyer_id!==id||row.counterparty_type==='broker')return;
      const time=Date.parse(at)||0;
      if(!byBusiness.has(row.business_id)||time>byBusiness.get(row.business_id)){
        byBusiness.set(row.business_id,time);
      }
    }
    for(const m of matches){
      if(m.material_sent_at)add(m,m.material_sent_at);
      if(m.vip_email_sent_at)add(m,m.vip_email_sent_at);
      if(/^נשלחו לקונה .+ קבצים:|^נשלח לקונה תקציר אנונימי/.test(m.last_action||''))add(m,m.last_action_at);
      if(sentStatuses.has(m.status)||m.match_source==='שליחת תקציר אנונימי'||
        /^אוטומטי - נשלחו קבצים ב/.test(m.match_source||''))add(m,null);
    }
    for(const d of distributions)if(d.delivery_status==='sent')add(d,d.sent_at);
    return Array.from(byBusiness,([business_id,time])=>({business_id,time})).sort((a,b)=>b.time-a.time);
  }

  function message(name,items){
    if(!items.length)return '';
    const hello='היי'+(name?' '+name:'')+', מה שלומך?';
    const deals=items.length===1
      ? 'יצא לך לעבור על מה ששלחתי לך לגבי '+items[0]+'?\nמה דעתך? יש לך עניין להתקדם עם העסק הזה?'
      : 'יצא לך לעבור על העסקים שהעברתי לך?\n'+items.map(x=>'• '+x).join('\n')+
        '\n\nיש חדש? יש עסק שמעניין אותך והיית רוצה להתקדם איתו?';
    return hello+'\n'+deals+'\nאם חסר לך מידע או שיש לך שאלות, אשמח לעזור.\nברוך';
  }

  function description(biz,fallback){
    const label=String(biz.anon_display_name||'').trim();
    const sensitive=[biz.internal_name,biz.business_number,biz.owner_name].some(value=>
      String(value||'').trim()&&label.toLowerCase().includes(String(value).trim().toLowerCase()));
    if(label&&label.length<=75&&!sensitive&&!/@|https?:|(?:\d[ .()\-]*){7}/i.test(label))return label;
    return fallback(biz);
  }

  async function history(table,fields,id){
    const rows=[];
    for(let start=0;;start+=500){
      const {data,error}=await root.supabaseClient.from(table).select(fields).eq('buyer_id',id)
        .order('id').range(start,start+499);
      if(error)throw error;
      rows.push(...data);
      if(data.length<500)return rows;
    }
  }
  async function getDeals(id){
    const [matches,distributions]=await Promise.all([
      history('matches','buyer_id,business_id,counterparty_type,status,material_sent_at,vip_email_sent_at,last_action,last_action_at,match_source',id),
      history('anon_distributions','buyer_id,business_id,delivery_status,sent_at',id)
    ]);
    const rows=transfers(id,matches,distributions);
    const businesses=new Map();
    for(let i=0;i<rows.length;i+=60){
      const ids=rows.slice(i,i+60).map(row=>row.business_id);
      const {data,error}=await root.supabaseClient.from('businesses')
        .select('id,internal_name,business_number,anon_display_name,owner_name,field,category,subcategory').in('id',ids);
      if(error)throw error;
      for(const biz of data)businesses.set(biz.id,biz);
    }
    return rows.filter(row=>businesses.has(row.business_id)).map(row=>({
      ...row,businesses:businesses.get(row.business_id),
      date:row.time?new Date(row.time).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'}):''
    }));
  }

  function bind(card,lead,phoneId,selector){
    if(!lead?.id||lead.is_archived)return;
    const contacts=card.querySelector('[data-card-contacts]');
    const phone=card.querySelector('#'+phoneId);
    const button=document.createElement('button');
    button.type='button';
    button.className='buyer-followup';
    button.textContent='וואטסאפ לקונה';
    const review=document.createElement('button');
    review.type='button';review.className='br-launch';review.textContent='מעקבי קונים';
    review.onclick=()=>{if(isBuyer())root.BSDBuyerReview.open(lead)};
    const isBuyer=()=>!selector||selector.value==='buyer'||(!selector.value&&!lead.lead_side&&lead.website_inquiry_kind==='buyer');
    button.onclick=()=>{
      if(!isBuyer())return;
      const freeOnly=review.isConnected;
      root.BSDBrokerFollowup.openBuyer(lead,{getDeals:freeOnly?async()=>[]:getDeals,message,description,draftPhone:phone.value,freeOnly});
    };
    function refresh(){
      const active=isBuyer();
      // Keep the secondary contact links intact when the form redraws them.
      const number=String(lead.phone||'').replace(/\D/g,'').replace(/^00/,'').replace(/^0/,'972').replace(/^9720/,'972');
      const primary=Array.from(contacts.querySelectorAll('a.bsd-contact-wa')).find(a=>a.href==='https://wa.me/'+number);
      if(primary)primary.style.display=active?'none':'';
      review.remove();
      if(!active){button.remove();return}
      if(primary)primary.after(button);
      else contacts.prepend(button);
      if(root.BSDBuyerReview&&root.BSDWhatsApp?.profile?.()?.role==='admin'&&lead.type==='buyer'){
        button.textContent='וואטסאפ חופשי';button.after(review);
      }
    }
    selector?.addEventListener('change',refresh);
    for(const field of card.querySelectorAll('#phone,#phone2,#contact2_phone,#wlPhone'))field.addEventListener('input',refresh);
    refresh();
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={transfers,message,description};
  else root.BSDBuyerFollowup={bind,description};
})(typeof window==='undefined'?null:window);
