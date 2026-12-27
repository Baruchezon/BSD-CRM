/* Shared, manual contact controls for person rows. Never sends on render or on channel selection. */
(function(root){
  'use strict';
  const W=root.BSDWhatsApp;
  const validTable=t=>['leads','businesses','brokers','training_leads'].includes(t);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function phones(values){
    return [...new Set((Array.isArray(values)?values:[values]).map(p=>W.normalize077(p)).filter(Boolean))];
  }
  function render(values,opts={}){
    const nums=phones(values);
    const blocked=opts.blocked===true, waBlocked=blocked||opts.waBlocked===true;
    const table=validTable(opts.table)&&opts.id?opts.table:'', id=table?String(opts.id):'';
    return '<span class="pc-list" dir="rtl" onclick="event.stopPropagation()">'+(nums.length?nums:[null]).map(n=>{
      const label=n?W.fmtPhone(n):'לא נמסר מספר תקין';
      const callDisabled=!n||blocked, waDisabled=!n||waBlocked;
      const reason=blocked?'יצירת קשר אינה זמינה לרשומה זו':'לא נמסר מספר תקין';
      return '<span class="pc-line"><bdi class="pc-number" dir="ltr">'+esc(label)+'</bdi><span class="pc-buttons">'+
        (callDisabled?'<button class="pc-action pc-call" type="button" disabled title="'+esc(reason)+'">📞 חיוג</button>':
          '<a class="pc-action pc-call" href="tel:+'+n+'" aria-label="חיוג אל '+esc(label)+'">📞 חיוג</a>')+
        '<button class="pc-action pc-wa" type="button" data-pc-phone="'+esc(n||'')+'" data-pc-table="'+esc(table)+'" data-pc-id="'+esc(id)+'" data-pc-name="'+esc(opts.name||'')+'" '+(waDisabled?'disabled title="'+esc(waBlocked?'שליחת וואטסאפ אינה זמינה לרשומה זו':reason)+'"':'onclick="event.stopPropagation();BSDPeopleContact.choose(this)" aria-label="וואטסאפ אל '+esc(label)+'"')+'>וואטסאפ</button></span></span>';
    }).join('')+'</span>';
  }
  function choose(button){
    const n=W.normalize077('+'+button.dataset.pcPhone);
    if(!n||button.disabled)return;
    const table=button.dataset.pcTable, id=button.dataset.pcId;
    const d=document.createElement('dialog');d.className='pc-dialog';d.dir='rtl';d.setAttribute('aria-label','בחירת מספר וואטסאפ לשליחה');
    d.innerHTML='<div class="pc-heading"><strong>שליחה בוואטסאפ</strong><button type="button" class="pc-action pc-close">סגירה</button></div>'+
      '<p>'+esc(button.dataset.pcName||'')+' <bdi dir="ltr">'+esc(W.fmtPhone(n))+'</bdi></p>'+
      '<a class="pc-action pc-channel" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+n+'">054 אישי</a>'+
      '<button type="button" class="pc-action pc-channel pc-077">077 של BSD</button>'+
      '<small>054 פותח שיחה בחשבון הוואטסאפ המחובר למכשיר. 077 פותח את מסך השליחה המאובטח של BSD. הודעה לא נשלחת עד לאישור שלך.</small>';
    const business=d.querySelector('.pc-077');business.disabled=!W.enabled()||typeof W.openListComposer!=='function';
    if(business.disabled)business.title='ערוץ 077 אינו זמין כרגע';
    d.querySelector('.pc-close').onclick=()=>d.close();
    d.querySelector('a').addEventListener('click',()=>d.close());
    business.onclick=()=>{d.close();W.openListComposer({table:validTable(table)?table:null,id,phone:n,name:button.dataset.pcName||''});};
    d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();
  }
  const api={render,choose,phones};
  root.BSDPeopleContact=api;
})(typeof window==='undefined'?globalThis:window);
