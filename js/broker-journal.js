(function(root){
  'use strict';
  const israel={timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
  const format=new Intl.DateTimeFormat('he-IL',israel);
  function localNow(){
    const parts=Object.fromEntries(format.formatToParts(new Date()).map(p=>[p.type,p.value]));
    return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute;
  }
  function mount(box,broker,editable,userName){
    if(!box)return;
    let saving=false,request=null,version=0,recognition=null;
    const canWrite=editable&&!broker?.is_archived;
    box.innerHTML=`
      <div class="bc-head"><strong>יומן שיחות</strong><span data-count></span></div>
      ${canWrite?`<label for="bc-summary">סיכום שיחה חדשה</label>
      <textarea id="bc-summary" rows="3" maxlength="12000" placeholder="מה עלה בשיחה ומה סיכמנו להמשך?" dir="auto"></textarea>
      <div class="bc-tools"><label><input type="checkbox" data-past> שיחה קודמת</label>
        <input type="datetime-local" aria-label="מועד השיחה לפי שעון ישראל" hidden>
        <button type="button" data-dictate class="btn btn-ghost" hidden>הכתבה</button>
        ${broker?'<button type="button" data-save class="btn btn-primary">שמירת שיחה</button>':''}
      </div>
      <small>${broker?'כל שיחה נשמרת בנפרד.':'השיחה תישמר עם יצירת הכרטיס.'} התאריך והשעה נרשמים אוטומטית לפי שעון ישראל.</small>`:''}
      <div role="status" aria-live="polite"></div>
      <div class="bc-log"></div>
      ${broker?'<button type="button" class="btn btn-ghost" data-more hidden>הצגת שיחות נוספות</button>':''}
      ${broker?.notes?'<details class="bc-old"><summary>סיכומים קודמים מהכרטיס</summary><p dir="auto"></p></details>':''}`;
    const $=s=>box.querySelector(s),status=$('[role=status]'),log=$('.bc-log'),more=$('[data-more]');
    if(broker?.notes)$('.bc-old p').textContent=broker.notes;
    function say(s,error=false){status.textContent=s;status.style.color=error?'#9e2036':'#076044'}
    async function load(reset){
      if(!broker)return;
      const my=++version;
      const start=reset?0:log.children.length;
      more.disabled=true;
      try{
        const {data,error,count}=await root.supabaseClient.from('record_notes')
          .select('id,broker_call_at,created_at,author_id,note_text',{count:'exact'})
          .eq('table_name','brokers').eq('record_id',broker.id).not('broker_call_at','is',null)
          .order('broker_call_at',{ascending:false}).order('created_at',{ascending:false}).order('id')
          .range(start,start+19);
        if(my!==version)return;
        if(error)throw error;
        if(reset)log.replaceChildren();
        $('span[data-count]').textContent=count?String(count)+' שיחות':'אין שיחות מתועדות ביומן';
        const seen=new Set([...log.children].map(x=>x.dataset.key));
        for(const r of data){
          if(seen.has(r.id))continue;
          const item=document.createElement('article');
          item.dataset.key=r.id;
          item.innerHTML='<header><time dir="ltr"></time><span></span></header><p dir="auto"></p>';
          const time=item.querySelector('time');time.dateTime=r.broker_call_at;
          time.textContent=format.format(new Date(r.broker_call_at));
          item.querySelector('span').textContent=userName(r.author_id);
          item.querySelector('p').textContent=r.note_text;
          log.append(item);
        }
        more.hidden=log.children.length>=count||data.length===0;more.textContent='הצגת שיחות נוספות';
        if(reset)log.scrollTop=0;
      }catch{
        if(my===version){say('טעינת יומן השיחות נכשלה. אפשר לנסות שוב.',true);more.hidden=false;more.textContent='טעינה חוזרת'}
      }finally{if(my===version)more.disabled=false}
    }
    if(more){more.onclick=()=>load(more.textContent==='טעינה חוזרת');load(true)}
    if(!canWrite)return;
    const input=$('textarea'),past=$('[data-past]'),date=$('[type=datetime-local]'),mic=$('[data-dictate]'),save=$('[data-save]');
    function dirty(){return !!input.value.trim()||!!recognition}
    function update(){
      input.disabled=saving||!!recognition;past.disabled=date.disabled=saving;mic.disabled=saving;
      if(save)save.disabled=saving||!!recognition||!input.value.trim();
    }
    past.onchange=()=>{date.hidden=!past.checked;date.max=localNow();if(past.checked&&!date.value)date.value=date.max;update()};
    input.oninput=()=>{say('');update()};
    const Speech=root.SpeechRecognition||root.webkitSpeechRecognition;
    if(Speech){
      mic.hidden=false;
      mic.onclick=()=>{
        if(recognition){recognition.stop();return}
        const rec=new Speech(),prefix=input.value.trim();recognition=rec;rec.lang='he-IL';rec.continuous=true;rec.interimResults=true;
        rec.onresult=e=>{
          const words=Array.from(e.results,r=>r[0].transcript.trim()).join(' ');
          input.value=[prefix,words].filter(Boolean).join(' ');update();
        };
        const done=()=>{recognition=null;mic.textContent='הכתבה';update()};
        rec.onend=done;
        rec.onerror=()=>say('ההכתבה לא זמינה. אפשר להקליד או להכתיב מהמקלדת.',true);
        try{rec.start();mic.textContent='סיום הכתבה';update()}catch{done();rec.onerror()}
      };
    }
    async function submit(id){
      if(saving||recognition){say('יש לסיים את ההכתבה או להמתין לסיום השמירה.',true);return false}
      const text=input.value.trim(),at=past.checked?date.value:null;
      if(!text)return true;
      if(past.checked&&(!at||at>localNow())){say('בחר מועד שיחה תקין שאינו בעתיד.',true);return false}
      if(!request||request.p_text!==text||request.p_local_time!==at||request.p_broker_id!==id)
        request={p_broker_id:id,p_note_id:root.crypto.randomUUID(),p_text:text,p_local_time:at};
      saving=true;update();say('שומר את השיחה…');
      try{
        const {data,error}=await root.supabaseClient.rpc('save_broker_call',request);
        if(error||data!==request.p_note_id)throw error||Error();
        request=null;input.value='';past.checked=false;date.value='';date.hidden=true;
        say('השיחה נשמרה ביומן');await load(true);return true;
      }catch(e){say(e.message?.includes('invalid_call_time')?'יש לבדוק את התאריך והשעה.':'שמירת השיחה לא אומתה. הטקסט נשאר כאן לניסיון חוזר.',true);return false}
      finally{saving=false;update()}
    }
    if(save)save.onclick=()=>submit(broker.id);
    update();
    return {dirty,submit,isBusy:()=>saving||!!recognition,focus:()=>input.focus()};
  }
  root.BSDBrokerJournal={mount};
})(window);
