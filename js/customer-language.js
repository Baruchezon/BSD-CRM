/* Outgoing language belongs to the recipient, independently of staff locale. */
(function(root){
  if(root.BSDLanguage)return;
  const en='<svg role="img" aria-label="אנגליה" width="17" height="11" viewBox="0 0 30 18" style="border:1px solid #8794a2;vertical-align:middle;border-radius:2px"><path fill="white" d="M0 0h30v18H0z"/><path stroke="#ce1124" stroke-width="3.6" d="M15 0v18M0 9h30"/></svg>', he='<svg role="img" aria-label="ישראל" width="16" height="12" viewBox="0 0 30 22" style="border:1px solid #8794a2;vertical-align:middle;border-radius:2px"><path fill="white" d="M0 0h30v22H0z"/><path stroke="#0038b8" stroke-width="2.6" d="M0 3h30M0 19h30"/><path stroke="#0038b8" stroke-width="1" fill="none" d="M15 5.7l4.6 8H10.4zM15 16.3l4.6-8H10.4z"/></svg>';
  const unavailable='אין גרסה מאומתת באנגלית במסלול הזה. אפשר לצרף קובץ PDF באנגלית בכפתור 077 בכרטיס. לא נשלח דבר.';
  const failure='לא ניתן לאמת את שפת הלקוח או לתרגם את התוכן. השליחה נעצרה.';
  const pending=new Map();
  function badge(r){
    const l=r?.owner_language;
    return '<span dir="ltr" role="img" style="display:inline-flex;flex:none;align-items:center;font:14px/1.1 Arial" title="שפת הלקוח" aria-label="'+(l==='en'?'אנגלית':l==='el'?'יוונית':'עברית')+'">'+(l==='en'?en:l==='el'?'🇬🇷':he)+'</span> ';
  }
  // Keep the flag on the physical right even when the name starts with Latin text.
  // escapedName is already HTML-escaped by the calling list renderer.
  function label(row,escapedName){
    if(!row)return '<bdi>'+escapedName+'</bdi>';
    return '<span dir="rtl" style="display:inline-flex;flex-direction:row;align-items:center;gap:4px;max-width:100%;min-width:0;vertical-align:middle;text-align:right">'+badge(row)+'<bdi style="min-width:0;overflow-wrap:anywhere">'+escapedName+'</bdi></span>';
  }
  function picker(table,row,editable=true){
    const id=row?.id||'', current=row?.owner_language||'he';
    const options=[['he',he,'עברית'],['en',en,'אנגלית']];
    if(current==='el')options.push(['el','🇬🇷','יוונית']);
    return '<div class="field full" data-customer-lang data-table="'+table+'" data-id="'+id+'" style="display:flex;flex-wrap:wrap;align-items:center;gap:0 5px;direction:rtl;margin:0">'+
      '<b style="color:#304661;font:600 13px Arial">שפת הלקוח</b><input type="hidden" id="owner_language" value="'+current+'">'+
      options.map(([key,flag,title])=>'<button type="button" data-choice="'+key+'" aria-pressed="'+(current===key)+'" '+(!editable?'disabled':'')+' style="font:600 13px Arial;display:inline-flex;align-items:center;justify-content:center;padding:0 1px;min-height:44px;width:auto;background:transparent;border:0;cursor:pointer;box-shadow:none"><span style="display:inline-flex;align-items:center;gap:4px;padding:4px 7px;min-height:26px;box-sizing:border-box;border-radius:6px;border:1px solid '+(key===current?'#507396;background:#e7f0fa;color:#123960':'#d3dce5;background:white;color:#465569')+'">'+flag+title+'</span></button>').join('')+
      '<small role="status" style="font:12px Arial;color:#475d70">'+(id?'הבחירה נשמרת מיד':'הבחירה תישמר עם הכרטיס')+' · הממשק שלך נשאר בעברית</small></div>';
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
        try{root.BSDDataCache?.remove('rows:'+table,CURRENT_PROFILE.id);if(table==='businesses')root.BSDDataCache?.remove('businesses-page',CURRENT_PROFILE.id);if(typeof renderTable==='function')renderTable();else if(typeof paint==='function')paint()}catch{}
      }
      field.value=next;
      buttons.forEach(b=>{const on=b.dataset.choice===next;b.setAttribute('aria-pressed',String(on));const s=b.firstElementChild.style;s.background=on?'#e7f0fa':'white';s.color=on?'#123960':'#465569';s.borderColor=on?'#507396':'#d3dce5'});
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
  root.BSDLanguage={allowsHebrew,badge,label,picker,change,english,hebrewOnly,compose,open,unavailable,failure};
})(window);
