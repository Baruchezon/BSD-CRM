(function(root){
  'use strict';
  if(root.BSDExposure)return;
  const options=[["facebook", "פייסבוק", "Facebook", "Facebook"], ["instagram", "אינסטגרם", "Instagram", "Instagram"], ["google", "גוגל", "Google", "Google"], ["chatgpt", "ChatGPT", "ChatGPT", "ChatGPT"], ["gemini", "Gemini", "Gemini", "Gemini"], ["claude", "Claude", "Claude", "Claude"], ["perplexity", "Perplexity", "Perplexity", "Perplexity"], ["grok", "Grok", "Grok", "Grok"], ["tiktok", "טיקטוק", "TikTok", "TikTok"], ["youtube", "יוטיוב", "YouTube", "YouTube"], ["linkedin", "לינקדאין", "LinkedIn", "LinkedIn"], ["whatsapp", "וואטסאפ", "WhatsApp", "WhatsApp"], ["friend", "המלצה מחבר או מכר", "Friend or acquaintance", "Рекомендация знакомого"], ["business_owner", "המלצה מבעל עסק", "Business owner recommendation", "Рекомендация владельца бизнеса"], ["broker", "הפניה ממתווך או סוכן", "Broker or agent referral", "Рекомендация брокера или агента"], ["returning", "לקוח חוזר", "Returning customer", "Повторный клиент"], ["previous_activity", "מכיר את BSD מפעילות קודמת", "Previous experience with BSD", "Знаком с BSD по предыдущей работе"], ["other", "אחר", "Other", "Другое"], ["dont_remember", "לא זוכר", "I do not remember", "Не помню"]];
  const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clean=v=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,200);
  function label(value,lang='he'){const row=options.find(x=>x[0]===value);return row?row[lang==='en'?2:lang==='ru'?3:1]:'';}
  function field(row={},prefix='exposure',lang='he',readonly=false){
    const title=lang==='en'?'How did you hear about us?':lang==='ru'?'Как вы о нас узнали?':'איך שמעת עלינו?';
    const placeholder=lang==='en'?'Select an option (optional)':lang==='ru'?'Выберите вариант (необязательно)':'בחירת מקור, רשות';
    const detail=lang==='en'?'Please specify (optional)':lang==='ru'?'Уточните (необязательно)':'אפשר לפרט כאן, רשות';
    return `<div class="field bsd-exposure" style="min-width:0;max-width:100%;text-align:start;margin:12px 0"><label for="${prefix}Source" style="display:block;margin-bottom:5px">${title}</label><select id="${prefix}Source" name="awareness_source" ${readonly?'disabled':''} style="font:inherit;font-size:16px;width:100%;max-width:100%;min-height:44px;box-sizing:border-box;padding:9px;border:1px solid #c7d2df;border-radius:8px;background:#fff;color:#143657" onchange="BSDExposure.toggle(this)"><option value="">${placeholder}</option>${options.map(x=>`<option value="${x[0]}" ${row.awareness_source===x[0]?'selected':''}>${escape(label(x[0],lang))}</option>`).join('')}</select><label class="bsd-exposure-other" for="${prefix}Other" ${row.awareness_source==='other'?'':'hidden'} style="margin-top:8px;display:${row.awareness_source==='other'?'block':'none'}"><span>${detail}</span><input id="${prefix}Other" name="awareness_other" maxlength="200" value="${escape(row.awareness_other)}" ${readonly?'disabled':''} style="font:inherit;font-size:16px;display:block;width:100%;max-width:100%;box-sizing:border-box;padding:9px;border:1px solid #c7d2df;border-radius:8px"></label></div>`;
  }
  function toggle(select){const wrap=select.closest('.bsd-exposure'),other=wrap?.querySelector('.bsd-exposure-other');if(other){other.hidden=select.value!=='other';other.style.display=select.value==='other'?'block':'none';}}
  function values(container=document){const source=container.querySelector('[name="awareness_source"]')?.value||'';return {awareness_source:options.some(x=>x[0]===source)?source:null,awareness_other:source==='other'?clean(container.querySelector('[name="awareness_other"]')?.value)||null:null};}
  function read(prefix){const select=document.getElementById(prefix+'Source');return select?values(select.closest('.bsd-exposure')):{};}
  function text(row){const l=label(row?.awareness_source);return l?(l+(row.awareness_source==='other'&&row.awareness_other?': '+row.awareness_other:'')):'לא ידוע';}
  function badge(row){if(row?._anonymous||row?._anon_scope)return '';return `<small style="display:block;font-size:14px;white-space:normal;overflow-wrap:anywhere">מקור חשיפה: ${escape(text(row))}</small>`;}
  let count=0;
  function mount(container=document){
    const lang=document.documentElement.lang?.split('-')[0]||'he';
    for(const form of container.querySelectorAll('form')){
      if(form.querySelector('[name="awareness_source"]')||form.matches('#demoform,[data-exposure-exclude]'))continue;
      if(!form.querySelector('[name="phone"], [name="alert_phone"]'))continue;
      const button=form.querySelector('button[type="submit"],input[type="submit"]');if(!button)continue;
      const holder=document.createElement('div');holder.innerHTML=field({},'exposure'+(++count),lang);
      const anchor=button.parentElement!==form&&button.parentElement.children.length<5?button.parentElement:button;
      anchor.before(holder.firstElementChild);
    }
  }
  function filters(prefix='exposureFilter'){return `<select id="${prefix}Source" aria-label="מקור הפנייה" onchange="renderTable()"><option value="">כל מקורות הפנייה</option></select><select id="${prefix}Awareness" aria-label="מקור החשיפה" onchange="renderTable()"><option value="">כל מקורות החשיפה</option><option value="unknown">מקור חשיפה לא ידוע</option>${options.map(x=>`<option value="${x[0]}">${x[1]}</option>`).join('')}</select><input type="date" id="${prefix}From" aria-label="מתאריך" onchange="renderTable()"><input type="date" id="${prefix}To" aria-label="עד תאריך" onchange="renderTable()"><select id="${prefix}Side" aria-label="קונים ומוכרים" onchange="renderTable()"><option value="">קונים ומוכרים</option><option value="buyer">קונים</option><option value="seller">מוכרים</option></select>`;}
  function prepareFilters(rows,prefix='exposureFilter'){const select=document.getElementById(prefix+'Source');if(!select)return;const selected=select.value;const sources=[...new Set(rows.map(r=>r.source).filter(Boolean))].sort();select.innerHTML='<option value="">כל מקורות הפנייה</option>'+sources.map(s=>`<option value="${escape(s)}">${escape(s)}</option>`).join('');select.value=sources.includes(selected)?selected:'';}
  function matches(row,prefix='exposureFilter'){
    const get=s=>document.getElementById(prefix+s)?.value||'';
    if(get('Source')&&row.source!==get('Source'))return false;
    const awareness=get('Awareness');if(awareness==='unknown'&&row.awareness_source&&row.awareness_source!=='dont_remember')return false;
    if(awareness&&awareness!=='unknown'&&row.awareness_source!==awareness)return false;
    const day=row.created_at?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(row.created_at)):'';
    if(get('From')&&(!day||day<get('From')))return false;if(get('To')&&(!day||day>get('To')))return false;
    const side=row.lead_side||(row.seller_id||row.internal_name?'seller':row.type);if(get('Side')&&side!==get('Side'))return false;
    return true;
  }
  root.BSDExposure={options,label,field,toggle,values,read,text,badge,mount,filters,prepareFilters,matches};
})(typeof window==='undefined'?globalThis:window);
