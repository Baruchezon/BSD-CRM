"""Playwright smoke test with synthetic contacts and no external network."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import re, os
base=Path(__file__).resolve().parents[1]
scripts=['connect360-navigation','whatsapp-api','people-list-contact','followup-visibility','broker-followup','buyer-followup','buyer-review','followup-center']
mock="""window.requireAuth=async()=>({role:'admin',status:'active',id:'admin'});
window.BSDReportingLive={start(){}};
window.BSD_CONFIG={WHATSAPP_API_UI:true};
window.writable=true;
window.times=0;
window.mode='live';
window.live=true;
window.testlog=[];
const buyer={id:'b1',type:'buyer',lead_side:'buyer',full_name:'אורי לוי',phone:'0501234567',phone_wa_active:false,created_at:'2025-02-01',is_test:false};
window.tables={leads:[buyer],bsd_buyer_transfers:['1','2','3'].map(business_id=>({buyer_id:'b1',business_id,sent_at:'2026-04-0'+business_id})),
 businesses:['מאפייה בצפון','בית הקפה במרכז','חנות בגדים בשרון'].map((anon_display_name,i)=>({id:String(i+1),is_test:false,internal_name:['הדר הצפון','קפה אביב','הבגד שלי'][i],anon_display_name,business_number:'00'+(i+1)})),
 matches:[{id:'m1',business_id:'1',buyer_id:'b1'}],
 record_notes:[{table_name:'leads',record_id:'b1',note_text:'בדקתי את הדר הצפון וזה לא מעניין אותי. לגבי קפה אביב תן לי לחשוב ואחזור אליך',created_at:'2026-04-01'}],
 whatsapp_messages:[],bsd_buyer_followups:[]};
window.supabaseClient={auth:{getSession:async()=>({data:{session:{}}})},from(t){
 let rows=tables[t]||[],write;
 return {select(){return this},order(){return this},eq(k,v){rows=rows.filter(x=>x[k]===v);return this},in(k,v){rows=rows.filter(x=>v.includes(x[k]));return this},is(k,v){rows=rows.filter(x=>x[k]==v);return this},contains(){return this},lt(){return this},gte(){return this},not(){return this},range(){
   if(t==='matches'&&window.failMatches)return Promise.resolve({error:{message:'offline'}});
   if(t==='matches'&&window.delayMatches)return new Promise(resolve=>window.finishMatches=()=>resolve({data:structuredClone(rows)}));
   return Promise.resolve({data:structuredClone(rows)})
 },
 insert(r){if(!writable)throw Error('db');write={...r,created_at:new Date().toISOString()};tables[t].push(write);return this},update(r){write=r;return this},single(){if(write.id)return {data:write};return {data:Object.assign(rows[0],write)}}
 }
}};
const W=window.BSDWhatsApp;
const status=()=>({ok:true,configured:true,mode,record:{phone:'972501234567',window_open:live,language:'he'}});
W.call=async(action,params)=>{if(action==='status')return status();
 if(action!=='send_text')throw Error(action);
 times++;
 tables.whatsapp_messages.push({lead_id:'b1',client_request_id:params.client_request_id,message_text:params.text,direction:'outbound',status:'delivered',sent_at:new Date().toISOString(),is_test:false});
 return {ok:true,id:'msg'}};
window.BSDLanguage={compose:async(p,t)=>t};
window.open=()=>({close(){},location:{set href(url){testlog.push(url)}}});
"""
html=re.sub(r'<script[^>]*></script>', '', (base/'followup-center.html').read_text())
html=re.sub(r'<link[^>]*>', '',html).replace('</head>', '<style>'+(base/'css/buyer-review.css').read_text()+(base/'css/people-list-contact.css').read_text()+'</style></head>')
html=html.replace('</body>', ''.join('<script>'+ (base/('js/'+s+'.js')).read_text()+'</script>' for s in scripts)+'<script>'+mock+'</script></body>')
control=re.sub(r'<script[^>]*></script>', '', (base/'control-center.html').read_text())
control=control.replace('</body>', '<script>window.supabaseClient={auth:{getUser:async()=>({data:{user:{id:"admin"}}})},from(){return {select(){return this},eq(){return this},order(){return this},single(){return {data:{role:"admin",status:"active"}}},range(){return {data:[]}}}}};</script>'+''.join('<script>'+(base/('js/'+s+'.js')).read_text()+'</script>' for s in ['connect360-navigation','control-center-preview'])+'</body>')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
 for width in [390,820,1300]:
  page=browser.new_page(viewport={'width':width,'height':850})
  page.set_default_timeout(3500)
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  page.on('dialog',lambda d:d.accept())
  page.route('**/*',lambda r:r.fulfill(content_type='text/html',body=control if 'control-center' in r.request.url else html) if r.request.url.startswith('https://test.invalid/') and r.request.resource_type=='document' else r.abort())
  page.goto('https://test.invalid/control-center.html')
  page.get_by_role('link',name='מעקבי קונים',exact=True).click()
  assert page.url.endswith('followup-center.html#buyers')
  loc=page.locator
  try:
   page.get_by_text('כל הקונים וההתאמות',exact=False).click()
   assert loc('.br-links a').first.get_attribute('href')=='match-detail.html?id=m1'
   assert 'הדר הצפון' in loc('.br-links').inner_text()
   assert loc('[data-br-pick]').count()==3
   loc('[data-br-pick][value="2"]').check()
   loc('[data-br-pick][value="3"]').check()
   preview=loc('[data-br-preview]').inner_text()
   assert 'היי אורי, מה שלומך?' in preview and 'קפה אביב' in preview and 'הבגד שלי' in preview and 'הדר הצפון' not in preview
   loc('[data-br-preview] button').click()
   loc('dialog.br article').first.wait_for()
   assert loc('dialog.br [data-i]:checked').count()==2
   assert 'קפה אביב' in loc('#br-msg').input_value()
   assert page.evaluate('testlog.length===0&&times===0')
   loc('[data-close]').click()
   page.evaluate("window.delayMatches=true")
   loc('#reload').click()
   page.wait_for_function("!!window.finishMatches")
   assert loc('.person[data-review]').count()==0
   page.evaluate("window.delayMatches=false;window.finishMatches()")
   loc('.person[data-review]').wait_for()
   page.evaluate("window.failMatches=true")
   loc('#reload').click()
   page.get_by_text('בדיקת ההתאמות והשליחות לא הושלמה',exact=False).wait_for()
   assert loc('.person[data-review]').count()==0
   page.evaluate("window.failMatches=false")
   page.get_by_text('בדוק שוב',exact=True).click()
   loc('.person[data-review]').click()
   loc('dialog.br article').first.wait_for()
   assert loc('dialog.br .br-match').first.get_attribute('href')=='match-detail.html?id=m1'
   assert 'התאמות שנבדקו · 1' in loc('dialog.br .br-total').inner_text()
   assert loc('.br-stop input').count()==0 and loc('.br-stop').count()==1
   assert loc('.br input[type=checkbox]').count()==2
   loc('.br input[data-i="1"]').check()
   assert 'לחשוב' in loc('#br-msg').input_value()
   assert page.eval_on_selector('dialog.br','d=>d.scrollWidth<=d.clientWidth+1')
   loc('.br input[data-i="0"]').check()
   assert 'הבגד שלי' in loc('#br-msg').input_value()
   assert 'קפה אביב' in loc('#br-msg').input_value()
   assert 'הדר הצפון' not in loc('#br-msg').input_value()
   loc('.br [data-anon]').click()
   assert 'הבגד שלי' not in loc('#br-msg').input_value()
   loc('#br-msg').fill('היי אורי, מה דעתך על העסקים ששלחתי?')
   loc('.br [data-personal]').click()
   loc('[data-confirm]').wait_for()
   assert page.evaluate('testlog.length===1&&times===0&&tables.bsd_buyer_followups[0].business_ids.length===2')
   loc('[data-close]').click()
   loc('.person[data-review]').click()
   loc('[data-confirm]').click()
   loc('.br-ok').first.wait_for()
   assert loc('.br-ok').count()==2
   loc('[data-i="1"]').check()
   loc('.br [data-api]').click()
   loc('.wa077-recipient input[type=checkbox]').check()
   loc('.wa077-recipient button').first.click()
   page.wait_for_function('times===1')
   page.get_by_text('פניות שנשלחו · 2').wait_for()
   page.evaluate('live=false')
   loc('[data-refresh]').click()
   loc('[data-i="1"]').check()
   assert loc('.br [data-api]').is_disabled() and loc('.br [data-personal]').is_enabled()
   page.evaluate("tables.record_notes[0].note_text+='. קפה אביב לא מעניין אותו'")
   loc('.br [data-personal]').click()
   assert page.evaluate('testlog.length===1')
   page.get_by_text('המידע השתנה',exact=False).wait_for()
   loc('[data-refresh]').click()
   assert loc('.br-stop').count()==2
   page.evaluate("tables.leads[0].whatsapp_opt_out_at='2026-06-01'")
   loc('[data-refresh]').click()
   loc('[data-i="0"]').check()
   assert loc('.br [data-personal]').is_disabled() and loc('.br [data-api]').is_disabled()
   assert page.evaluate('times===1&&testlog.length===1')
   loc('[data-close]').click()
   page.evaluate("""() => {
    tables.bsd_buyer_followups=[];tables.whatsapp_messages=[];
    tables.leads[0].whatsapp_opt_out_at=null;
    tables.leads[0].intake_conversation_summary='העברתי לו את המצגת של הבגד שלי';
    tables.bsd_buyer_transfers=[];
    tables.rpt_matches=[{buyer_id:'b1',business_id:'2',id:'m2',business_name:'קפה אביב',status:'התאמה חדשה'}];
    tables.record_notes=[{table_name:'leads',record_id:'b1',note_text:'הדר הצפון לא מעניין אותו'}];
    tables.matches[0].report_log='קיבל פרטים ראשונים';
    tables.matches[0].status='הקונה לא מעוניין';
    window.BSDWhatsApp.profile=()=>({id:'admin'});
    const f=window.supabaseClient.from;
    window.supabaseClient.from=t=>{const q=f(t);if(t==='record_notes'){const insert=q.insert.bind(q);q.insert=r=>insert({...r,id:'note1'})}return q}
   }""")
   loc('#reload').click()
   loc('#search').fill('קפה אביב')
   loc('.person[data-review]').click()
   page.get_by_text('עסקים שהועברו · 2').wait_for()
   assert loc('dialog.br article').count()==3
   assert loc('dialog.br .br-stop').count()==1
   assert loc('dialog.br [data-i]').count()==1
   loc('dialog.br [data-verify]').click()
   page.get_by_text('עסקים שהועברו · 3').wait_for()
   assert loc('dialog.br [data-i]').count()==2
   assert loc('dialog.br .br-stop input').count()==0
   assert page.evaluate('times===1&&testlog.length===1')
   assert not errors,errors
   print(width,'PASS')
  except:
   print(errors,loc('body').inner_text()[-1000:])
   raise
  page.close()
 browser.close()
