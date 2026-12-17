/* Outgoing language belongs to the recipient, independently of staff locale. */
(function(root){
  if(root.BSDLanguage)return;
  const en='<svg role="img" aria-label="אנגליה" width="30" height="19" viewBox="0 0 30 18" style="border:1px solid #8794a2;vertical-align:middle;border-radius:2px"><path fill="white" d="M0 0h30v18H0z"/><path stroke="#ce1124" stroke-width="3.6" d="M15 0v18M0 9h30"/></svg>', he='<svg role="img" aria-label="ישראל" width="27" height="20" viewBox="0 0 30 22" style="border:1px solid #8794a2;vertical-align:middle;border-radius:2px"><path fill="white" d="M0 0h30v22H0z"/><path stroke="#0038b8" stroke-width="2.6" d="M0 3h30M0 19h30"/><path stroke="#0038b8" stroke-width="1" fill="none" d="M15 5.7l4.6 8H10.4zM15 16.3l4.6-8H10.4z"/></svg>';
  const unavailable='אין גרסה מאומתת באנגלית במסלול הזה. אפשר לצרף קובץ PDF באנגלית בכפתור 077 בכרטיס. לא נשלח דבר.';
  const failure='לא ניתן לאמת את שפת הלקוח או לתרגם את התוכן. השליחה נעצרה.';
  const pending=new Map();
  function badge(r){
    const l=r?.owner_language;
    return '<span dir="ltr" role="img" style="font:19px/1.2 Arial" title="שפת הלקוח" aria-label="'+(l==='en'?'אנגלית':l==='el'?'יוונית':'עברית')+'">'+(l==='en'?en:l==='el'?'🇬🇷':he)+'</span> ';
  }
  function picker(table,row,editable=true){
    const id=row?.id||'', current=row?.owner_language||'he';
    const options=[['he',he,'עברית'],['en',en,'אנגלית']];
    if(current==='el')options.push(['el','🇬🇷','יוונית']);
    return '<div class="field full" data-customer-lang data-table="'+table+'" data-id="'+id+'" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;direction:rtl;margin:6px 0">'+
      '<b style="color:#17365d">שפת הלקוח</b><input type="hidden" id="owner_language" value="'+current+'">'+
      options.map(([key,flag,title])=>'<button type="button" data-choice="'+key+'" aria-pressed="'+(current===key)+'" '+(!editable?'disabled':'')+' style="font:bold 16px Arial;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:6px 10px;min-height:44px;width:auto;border-radius:10px;border:2px solid #26476b;cursor:pointer;background:'+(key===current?'#17365d;color:white':'white;color:#17365d')+'"><span style="font-size:23px">'+flag+'</span>'+title+'</button>').join('')+
      '<small role="status" style="font:14px Arial;color:#29425e">'+(id?'הבחירה נשמרת מיד':'הבחירה תישמר עם הכרטיס')+' · הממשק שלך נשאר בעברית</small></div>';
  }
  async function change(btn){
    const box=btn.closest('[data-customer-lang]'),{table,id}=box.dataset, next=btn.dataset.choice;
    const field=box.querySelector('input'),status=box.querySelector('small'),buttons=box.querySelectorAll('button');
    if(btn.disabled||next===field.value||pending.has(id))return;
    buttons.forEach(b=>b.disabled=true);
    try{
      if(id){
        status.textContent='שומר שפה…';
        const write=root.supabaseClient.from(table).update({owner_language:next}).eq('id',id).eq('owner_language',field.value).select('id,owner_language').single();
        const saving=Promise.resolve(write);pending.set(id,saving);
        const {error,data}=await saving;
        if(error||data?.owner_language!==next)throw Error();
        const rows=table==='leads'&&typeof LEAD_INFO!=='undefined'?Object.values(LEAD_INFO):typeof currentRows==='function'?currentRows():table==='leads'?ALL_LEADS:table==='businesses'?ALL_BIZ:ALL_BROKERS;
        const row=rows.find(x=>x.id===id);
        if(row)row.owner_language=next;
        try{root.BSDDataCache?.remove('rows:'+table,CURRENT_PROFILE.id);renderTable()}catch{}
      }
      field.value=next;
      buttons.forEach(b=>{const on=b.dataset.choice===next;b.setAttribute('aria-pressed',String(on));b.style.background=on?'#17365d':'white';b.style.color=on?'white':'#17365d'});
      status.textContent=(id?'נשמר · ':'')+(next==='en'?'תוכן ללקוח באנגלית בלבד':next==='el'?'יוונית':'תוכן ללקוח בעברית')+' · הממשק שלך נשאר בעברית';
    }catch{status.textContent='השפה לא נשמרה. יש לרענן את הכרטיס ולבדוק הרשאות.'}
    finally{pending.delete(id);buttons.forEach(b=>b.disabled=false)}
  }
  document.addEventListener('click',e=>{const b=e.target.closest?.('[data-customer-lang] button[data-choice]');if(b){e.preventDefault();change(b)}});
  document.addEventListener('submit',e=>{if(pending.size){e.preventDefault();e.stopImmediatePropagation();alert('שמירת השפה עדיין מתבצעת. יש להמתין לסיום.')}},true);
  async function english(table,id){
    if(pending.has(id))await pending.get(id);
    const {data,error}=await root.supabaseClient.from(table).select('owner_language').eq('id',id).single();
    if(error||!data?.owner_language)throw Error(failure);
    return data.owner_language==='en';
  }
  async function hebrewOnly(table,id){
    try{if(!await english(table,id))return true;alert(unavailable)}catch{alert(failure)}
    return false;
  }
  async function compose(phone,text,record){
    if(pending.size)await Promise.all(pending.values());
    const {data,error}=await root.supabaseClient.functions.invoke('whatsapp-send',{body:{action:'prepare_personal',phone,text,record}});
    if(error||!data?.ok||!data.text)throw Error(failure);
    return data.text;
  }
  async function open(phone,text,record){
    const w=root.open('','_blank');
    try{
      const out=await compose(phone,text,record);
      const url='https://wa.me/'+phone+'?text='+encodeURIComponent(out);
      if(w&&!w.closed)w.location.href=url;else root.location.href=url;
      return true;
    }catch{w?.close();alert(failure);return false}
  }
  async function allowsHebrew(phone){
    const {data,error}=await root.supabaseClient.rpc('bsd_english_contact',{p_phone:phone});
    if(error||data!==false){alert(error?failure:unavailable);return false}
    return true;
  }
  root.BSDLanguage={allowsHebrew,badge,picker,change,english,hebrewOnly,compose,open,unavailable,failure};
})(window);
