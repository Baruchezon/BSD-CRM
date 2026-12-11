import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../businesses.html', import.meta.url), 'utf8');
const source = fs.readFileSync(new URL('../js/business-distribution.js', import.meta.url), 'utf8');
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function center(){
  const elements = Object.fromEntries(['distributionPage', 'distributionRows', 'distributionSave', 'distributionReload', 'distributionSearch', 'distributionStatus', 'distributionBusiness', 'distributionShowAll', 'distributionEmpty', 'distributionCount'].map(id => [id, {value:'', children:[], addEventListener(){}}]));
  const calls = [];
  const windowListeners = {};
  const business = {id:'biz-1', internal_name:'עסק <אחד>', business_number:'1001', city:'נס ציונה', distribution_status:'all_authorized', anon_card_active:true, public_listing_active:false, listing_status:'active', is_archived:false};
  const context = {
    document:{getElementById:id=>elements[id]}, window:{addEventListener:(name,handler)=>windowListeners[name]=handler}, console, CSS:{escape:value=>value},
    esc:escape, CURRENT_PROFILE:{role:'admin'},
    DISTRIBUTION_CHANNELS:[{key:'facebook',label:'פייסבוק'},{key:'instagram',label:'אינסטגרם'},{key:'vip',label:'לקוחות VIP'},{key:'email_alerts',label:'דיוור במייל (לבעל העסק)'},{key:'whatsapp',label:'וואטסאפ'}],
    fmtMoney:String, agreementListBadge:()=>'', ACCESS_LEVEL_LABEL:{full:'גישה מלאה'},
    queuePortalDistributionNotice(){}, sendBusinessDistributionNotices:async()=>{}, refreshDistributionDeliveryStatus(){},
    distributionActor:()=> 'ברוך', distributionChannelError:error=>error.message,
  };
  context.window.supabaseClient = {
    from:table=>({select:()=>({eq:()=>({single:async()=>({data:{...business}})})})}),
    rpc:async(name,params)=>{calls.push({name,...params}); return {data:{enabled:params.p_enabled}};}
  };
  vm.createContext(context);
  vm.runInContext(html.slice(html.indexOf('function distributionGrantChanges(state){'), html.indexOf('async function saveBusinessGrantChanges')),context);
  vm.runInContext(source.replace('  window.BSDBusinessDistribution = {', '  window.testCenter = {makeRow, renderRow, renderCompactRow, controlMark, originalReportRows, sentReceipts, reportHistory, setControlFacts:value=>controlFacts=value, setFlag, saveRow, rows, filter, onChange, mergeFreshRow, setUsers:list=>users=list};\n  window.BSDBusinessDistribution = {'), context);
  return {...context.window.testCenter,elements,business,calls,windowListeners,context};
}

test('schematic contains every existing channel once, preserves checked state and escapes names',()=>{
  const c=center();
  const row=c.makeRow(c.business,[],{facebook:true,instagram:false,vip:true,email_alerts:false,whatsapp:false},false);
  const markup=c.renderRow(row);
  assert.ok(markup.includes('עסק &lt;אחד&gt;'));
  assert.ok(markup.includes('<svg'));
  for(const key of ['agents','public','anon','facebook','instagram','vip','email_alerts','whatsapp','selective']){
    assert.equal((markup.match(new RegExp(`data-flag="${key}"`,'g'))||[]).length,1,key);
  }
  assert.match(markup,/data-flag="facebook"[^>]*checked/);
  assert.doesNotMatch(markup,/data-flag="instagram"[^>]*checked/);
});

test('exact business selection and search intersect without discarding pending edits',()=>{
  const c=center();
  const second={...c.business,id:'biz-2',internal_name:'מאפייה',city:'תל אביב'};
  const row=c.makeRow(c.business,[],{facebook:false},false);
  c.setFlag(row,'facebook',true);
  c.rows.set(c.business.id,row);
  c.rows.set(second.id,c.makeRow(second,[],{},false));
  c.elements.distributionRows.children=[{dataset:{id:'biz-1'}},{dataset:{id:'biz-2'}}];
  c.elements.distributionBusiness.value='biz-1';
  c.filter();
  assert.equal(c.elements.distributionRows.children[0].hidden,false);
  assert.equal(c.elements.distributionRows.children[1].hidden,true);
  c.elements.distributionSearch.value='תל אביב';
  c.filter();
  assert.equal(c.elements.distributionEmpty.hidden,false);
  c.elements.distributionSearch.value='';
  c.elements.distributionBusiness.value='';
  c.filter();
  assert.equal(c.elements.distributionCount.textContent,'2 מתוך 2 עסקים');
  assert.equal(row.flags.facebook,true);
});

test('central channel toggle uses the same card RPC and leaves agent permissions intact',async()=>{
  const c=center();
  const grant={id:'grant-1',granted_to:'agent-1',access_level:'full'};
  const row=c.makeRow(c.business,[grant],{facebook:true},false);
  c.setFlag(row,'facebook',false);
  await c.saveRow(row);
  assert.deepEqual(c.calls,[{name:'business_distribution_set',p_business_id:'biz-1',p_channel:'facebook',p_enabled:false,p_actor:'ברוך'}]);
  assert.equal(row.channels.facebook,false);
  assert.equal(row.draft.get('agent-1'),'full');
  assert.equal(row.b.distribution_status,'all_authorized');
  assert.equal(Object.keys(row.flags).length,0);
});

function agreementContext(allowed=true,signed=false,blocked=false,updateError=null){
  const business={id:'biz-1',agreement_status:signed?'יש הסכם חתום':'אין הסכם',owner_name:'בעל העסק',owner_phone:'0541234567',internal_name:'שם העסק'};
  const field={value:business.agreement_status};
  const form={dataset:{bizId:business.id}};
  const calls=[];
  const context={ALL_BIZ:[business],ARCHIVED_BIZ:[],canSendAgreement:()=>allowed,toast:message=>calls.push({message}),renderTable(){},URLSearchParams,
    document:{getElementById:id=>id==='bizForm'?form:field,querySelector:()=>null},
    BIZ_DIRTY_BASE:{agreement_status:'אין הסכם',notes:'הערה קודמת'},
    window:{BSD_CONFIG:{},open:(url,target)=>{
      if(url !== 'about:blank'){ calls.push({url,target}); return null; }
      calls.push({openingTab:true});
      if(blocked) return null;
      return {location:{replace:url=>calls.push({url,target})},close:()=>calls.push({closedTab:true})};
    },location:{assign:url=>calls.push({url,sameTab:true})},supabaseClient:{from:()=>({update:patch=>({eq:async()=>{calls.push({patch});return {error:updateError};}})})}}
  };
  vm.createContext(context);
  const start=html.indexOf('async function sendAgreementForBiz(id){');
  const end=html.indexOf('async function openSendPresentationsModal()',start);
  vm.runInContext(html.slice(start,end),context);
  return {context,business,field,calls};
}

test('card uses the existing seller agreement screen and keeps open form status in sync',async()=>{
  const {context,business,field,calls}=agreementContext();
  await context.sendAgreementForBiz(business.id);
  assert.equal(field.value,'נשלח הסכם לחתימה');
  assert.equal(context.BIZ_DIRTY_BASE.notes,'הערה קודמת');
  assert.equal('agreement_status' in context.BIZ_DIRTY_BASE,false);
  assert.deepEqual(calls[0],{openingTab:true});
  const link=new URL(calls.find(call=>call.url).url);
  assert.equal(link.pathname,'/bsd-contracts/bsd-admin-prep.html');
  assert.equal(link.searchParams.get('recordId'),business.id);
  assert.equal(link.searchParams.get('recordTable'),'businesses');
  assert.equal(link.searchParams.get('type'),'seller');
  assert.equal(link.searchParams.get('phone'),business.owner_phone);
});

test('agreement action enforces existing permission and preserves signed status',async()=>{
  const denied=agreementContext(false);
  await denied.context.sendAgreementForBiz('biz-1');
  assert.equal(denied.calls.filter(call=>call.url||call.patch).length,0);
  const signed=agreementContext(true,true);
  await signed.context.sendAgreementForBiz('biz-1');
  assert.equal(signed.business.agreement_status,'יש הסכם חתום');
  assert.equal(signed.calls.filter(call=>call.patch).length,0);
  assert.equal(signed.calls.filter(call=>call.url).length,1);
});


test('agreement opens in the current tab if popups are blocked, and closes the new tab on save failure',async()=>{
  const blocked=agreementContext(true,false,true);
  await blocked.context.sendAgreementForBiz('biz-1');
  assert.equal(blocked.calls.find(call=>call.url).sameTab,true);

  const deniedUpdate=agreementContext(true,false,false,Error('update failed'));
  await deniedUpdate.context.sendAgreementForBiz('biz-1');
  assert.equal(deniedUpdate.business.agreement_status,'אין הסכם');
  assert.ok(deniedUpdate.calls.some(call=>call.closedTab));
  assert.ok(!deniedUpdate.calls.some(call=>call.url));
});

test('checking personal permissions immediately opens agent and level selectors in the agents section',()=>{
  const c=center();
  c.setUsers([{id:'agent-1',full_name:'סוכן לדוגמה'}]);
  const row=c.makeRow({...c.business,distribution_status:'not_distributed'},[],{},false);
  c.rows.set(row.b.id,row);
  const element={dataset:{id:row.b.id}};
  c.elements.distributionRows.children=[element];
  c.elements.distributionRows.querySelector=()=>element;
  const input={dataset:{flag:'selective'},checked:true,closest:()=>element};
  c.onChange({target:input});
  assert.equal(row.editor,true);
  const markup=element.outerHTML;
  assert.match(markup,/aria-expanded="true"/);
  assert.match(markup,/data-new-user/);
  assert.match(markup,/data-new-level/);
  assert.match(markup,/סוכן לדוגמה/);
  const agentSection=markup.slice(markup.indexOf('aria-label="סוכנים והרשאות"'),markup.indexOf('</section>'));
  assert.match(agentSection,/id="distributionGrants_biz-1"/);
});

test('refresh receives saved card flags and grants without losing a different local checkbox or grant edit',()=>{
  const c=center();
  const original={id:'g1',granted_to:'agent-1',access_level:'anonymous'};
  const row=c.makeRow(c.business,[original],{facebook:false},false);
  row.flags.facebook=true;
  row.draft.set('agent-1','full');
  const changed={...c.business,public_listing_active:true};
  const remoteGrants=[{id:'g1',granted_to:'agent-1',access_level:'none'},{id:'g2',granted_to:'agent-2',access_level:'anonymous'}];
  c.mergeFreshRow(row,changed,remoteGrants,{facebook:false},false);
  assert.equal(row.b.public_listing_active,true);
  assert.equal(row.flags.facebook,true);
  assert.equal(row.draft.get('agent-1'),'full');
  assert.equal(row.original.get('agent-1').access_level,'anonymous','conflicting edited grant retains its old baseline for the save conflict check');
  assert.equal(row.draft.get('agent-2'),'anonymous');
});

test('delivery messages distinguish stored changes from a delivered notification',()=>{
  const start=html.indexOf('function distributionDeliveryText(health){');
  const end=html.indexOf('async function refreshDistributionDeliveryStatus',start);
  const ctx={};vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
  assert.match(ctx.distributionDeliveryText({configured:false,latest_status:'pending'}),/אינן מחוברות/);
  assert.doesNotMatch(ctx.distributionDeliveryText({configured:false,latest_status:'pending'}),/התקבל אישור/);
  assert.match(ctx.distributionDeliveryText({configured:true,latest_status:'pending'}),/ממתינה/);
  assert.match(ctx.distributionDeliveryText({configured:true,latest_status:'sent'}),/התקבל אישור/);
  assert.match(ctx.distributionDeliveryText({configured:true,latest_status:'failed'}),/נכשלה/);
});

test('channel ticks reach the shared card table even when another part of the row fails',async()=>{
  const c=center();
  c.business.anon_card_active=false;
  const row=c.makeRow(c.business,[],{facebook:false,instagram:false},false);
  c.setFlag(row,'facebook',true);
  c.setFlag(row,'anon',true);
  await assert.rejects(()=>c.saveRow(row));
  assert.deepEqual(c.calls,[{name:'business_distribution_set',p_business_id:'biz-1',p_channel:'facebook',p_enabled:true,p_actor:'ברוך'}]);
  assert.equal(row.channels.facebook,true);
  assert.equal('facebook' in row.flags,false);
  assert.equal(row.flags.anon,true);
});

test('an open business card refreshes its distribution block when the tab regains focus',()=>{
  const c=center();
  assert.equal(typeof c.windowListeners.focus,'function');
  c.elements.distributionPage.hidden=true;
  let opened=null;
  c.context.document.hidden=false;
  const getById=c.context.document.getElementById;
  c.context.document.getElementById=id=>id==='bizForm'?{dataset:{bizId:'biz-9'}}:getById(id);
  c.context.bsdRevalidateOpenBizForm=async id=>{opened=id;};
  c.context.distributionGrantChanges=()=>[];
  c.context.loadBizChannelChecks=()=>{};
  c.context.loadFacebookRequest=()=>{};
  c.context.document.querySelector=()=>null;
  c.windowListeners.focus();
  assert.equal(opened,'biz-9');
});

test('compact center does not mistake channel authorization for email delivery',()=>{
  const c=center();
  const row=c.makeRow(c.business,[],{facebook:true,instagram:false,vip:true,email_alerts:true,whatsapp:false},false);
  const markup=c.renderCompactRow(row);
  assert.match(markup,/עסק &lt;אחד&gt;/);
  assert.match(markup,/data-flag="email_alerts" checked/);
  assert.match(markup,/שליחה לא אומתה/);
  assert.match(markup,/data-control-history/);
  assert.equal((markup.match(/role="cell"/g)||[]).length,22);
});
test('compact center separates personal access and all agents',()=>{
  const c=center();
  const row=c.makeRow({...c.business,distribution_status:'selective'},[{id:'g1',granted_to:'agent1',access_level:'full'}],{},false);
  const markup=c.renderCompactRow(row);
  assert.doesNotMatch(markup,/data-flag="agents" checked/);
  assert.match(markup,/ניהול הרשאות אישיות בכרטיס העסק/);
  assert.match(markup,/גישה אישית: כן/);
});
test('report history sorts newest reporting period first and is isolated by business',()=>{
  const c=center();
  c.setControlFacts({portals:null,stats:null,reports:new Map([['biz-1',[{period_to:'2026-11-27'},{period_to:'2026-12-04'}]],['biz-2',[{period_to:'2026-12-11'}]]])});
  assert.equal(c.reportHistory('biz-1')[0].period_to,'2026-12-04');
  assert.equal(c.reportHistory('biz-1').length,2);
  assert.equal(c.reportHistory('missing').length,0);
});

test('original report links use validated Drive IDs, escape names and never invent a mail receipt',()=>{
  const c=center();
  const markup=c.originalReportRows({status:'linked',documents:[
    {id:'report_file_0001',name:'<script>bad</script>',modifiedTime:'2026-12-04T10:00:00Z',url:'https://bad.example'},
    {id:'invalid" onclick="bad',name:'bad record'}
  ]});
  assert.match(markup,/https:\/\/drive\.google\.com\/open\?id=report_file_0001/);
  assert.match(markup,/&lt;script&gt;/);
  assert.doesNotMatch(markup,/bad\.example|onclick|bad record/);
  assert.match(markup,/שליחה לא אומתה/);
  assert.match(c.originalReportRows({status:'missing',documents:[]}),/לא נמצאה/);
});

test('verified receipt matches business and exact original file, not another file or uncertain status',()=>{
  const c=center();
  c.setControlFacts({portals:null,stats:null,reports:null,policies:null,runs:new Map([
    ['biz-1',[{action:'report_email',state:'accepted',drive_file_id:'report_file_0001',receipt_id:'provider-1',completed_at:'2026-12-11T10:00:00Z'},
      {action:'report_email',state:'unknown',drive_file_id:'report_file_0002',receipt_id:'provider-2',completed_at:'2026-12-11T10:00:00Z'}]],
    ['biz-2',[{action:'report_email',state:'verified',drive_file_id:'report_file_0002',receipt_id:'provider-3',completed_at:'2026-12-11T10:00:00Z'}]]
  ])});
  assert.equal(c.sentReceipts('biz-1','report_file_0001').length,1);
  assert.equal(c.sentReceipts('biz-1','report_file_0002').length,0);
  assert.equal(c.sentReceipts('biz-2','report_file_0002').length,1);
  const html=c.originalReportRows({status:'linked',documents:[{id:'report_file_0001',name:'דוח.pdf'}]},'biz-1');
  assert.match(html,/התקבל אצל ספק השליחה/);
});
test('new directive controls never pretend to be available before their schema is installed',()=>{
  const c=center();
  const row=c.makeRow({...c.business,is_test:false},[],{},false);
  const markup=c.renderCompactRow(row);
  assert.match(markup,/הפקת דוח לא זמין/);
  assert.doesNotMatch(markup,/data-operation="report_generate"/);
});
