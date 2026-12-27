import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
function uiContext(){
 const document={readyState:'loading',addEventListener(){},getElementById(){return null}};
 const window={addEventListener(){},document};
 const ctx=vm.createContext({window,document});
 vm.runInContext(read('js/globalSearch.js'),ctx);
 return window.BSDGlobalSearch;
}
const id='12345678-1234-1234-1234-123456789abc';
test('canonical card URLs are explicit, table-specific and safe',()=>{
 const S=uiContext();
 assert.equal(S.cardHref('businesses.html?open='+id),'businesses.html?open='+id+'&from=search');
 assert.equal(S.cardHref('leads.html?open='+id),'leads.html?open='+id+'&from=search');
 assert.equal(S.cardHref('real-estate.html?record='+id),'real-estate.html?record='+id);
 assert.equal(S.cardHref('leads-hub.html?open='+id+'&tab=y2026'),'leads-hub.html?open='+id+'&tab=y2026');
 assert.equal(S.cardHref('tasks.html?open='+id),'tasks.html?open='+id);
 assert.equal(S.cardHref('match-detail.html?id='+id),'match-detail.html?id='+id);
 assert.equal(S.cardHref('leads.html?open='+'-'.repeat(36)),'#');
 assert.equal(S.cardHref('https://evil.invalid/?open='+id),'#');
 assert.equal(S.cardHref('javascript:alert(1)'),'#');
});
test('presence reports only verified roles, with explicit negatives',()=>{
 const S=uiContext();
 const html=S.presenceHtml({presence:{business:true,buyer:false,lead:false}});
 assert.match(html,/כרטיס עסק: קיים/);
 assert.match(html,/ברשימת הקונים: לא נמצא/);
 assert.match(html,/ברשימת הלידים: לא נמצא/);
 assert.equal(S.presenceHtml({}), '');
});
test('both workspaces use the same RLS-protected search and real estate record router',()=>{
 const js=read('js/globalSearch.js'),estate=read('js/estate.js');
 assert.equal((js.match(/rpc\('bsd_unified_search_v2'/g)||[]).length,1);
 assert.match(js,/searchPage\(q, append \? offset : 0, controller\)/);
 assert.match(js,/searchPage\(q, 0, elseController\)/);
 assert.match(estate,/BSDGlobalSearch\.mount\(\$\("globalSearch"\)\)/);
 assert.match(estate,/requestRecord && find\(requestRecord\)\) go\("open", requestRecord\)/);
 for(const page of ['app.html','leads.html','businesses.html','leads-hub.html','brokers.html','real-estate.html'])
  assert.match(read(page),/globalSearch\.js\?v=202612270820/,page);
 const sql=read('supabase/migrations/20261223064500_unified_card_search.sql');
 assert.match(sql,/security invoker/);
 assert.match(sql,/b\.seller_id=l\.id or b\.id=l\.id/);
 assert.match(sql,/public\.estate_access\(\) in \('admin','edit','read'\)/);
 assert.match(sql,/revoke all on function public\.bsd_unified_search\(text,integer\) from public,anon/);
});
test('inline meeting preview opens without asking for a popup and prints its own document',()=>{
 const ctx={};
 const node=tag=>({tag,style:{},children:[],append(...a){this.children.push(...a)},setAttribute(){},remove(){this.isConnected=false},isConnected:true});
 const body=node('body');
 const document={getElementById:()=>null,createElement(tag){
   const n=node(tag);if(tag==='iframe'){n.contentWindow={focus(){},print(){ctx.printCalled=true}};n.contentDocument={fonts:{ready:Promise.resolve()}};}return n;
 },body:{appendChild(x){body.append(x)}},addEventListener(){},removeEventListener(){}};
 Object.assign(ctx,{document,console,window:{},setTimeout});
 vm.runInNewContext(read('js/meetingPrepSheet.js'),ctx);
 const overlay=ctx.BSDMeetingSheet.openHtml('<html><body>פגישה</body></html>');
 const [bar,frame]=overlay.children;
 assert.equal(frame.srcdoc,'<html><body>פגישה</body></html>');
 assert.match(bar.children[1].textContent,/הדפסה/);
 return frame.onload().then(()=>{assert.equal(bar.children[1].disabled,false);bar.children[1].onclick();assert.equal(ctx.printCalled,true);bar.children[3].onclick();assert.equal(overlay.isConnected,false);});
});

test('v2 searches authorized records and supports single digits, evidence, and unbounded paging',()=> {
 const sql=read('supabase/migrations/20261227082006_bsd_global_search_v2.sql');
 const main=sql.slice(sql.indexOf('create or replace function public.bsd_unified_search_v2('));
 assert.match(main,/security invoker/);
 assert.match(main,/auth.uid\(\) is null/);
 assert.match(main,/revoke all on function public\.bsd_unified_search_v2\(text,integer,integer\) from public,anon/);
 assert.match(sql,/f.role in \('admin','manager'\)/);
 assert.match(sql,/bsd_search_v2_subscribers/);
 assert.match(sql,/when p.digits<>'' then exists/);
 assert.match(sql,/count\(\*\) over\(\) total/);
 assert.match(sql,/offset \(select off from params\)/);
 assert.match(sql,/matched_excerpt text/);
 for(const table of ['leads','businesses','brokers','record_notes','phone_calls','match_meetings','business_file_meta','business_sale_files','leads_2026_review','training_leads','tasks','matches','match_activity_log','estate_records','business_alert_subscribers']) assert.ok(sql.includes('public.'+table),table);
});
