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
  const business = {id:'biz-1', internal_name:'עסק <אחד>', business_number:'1001', city:'נס ציונה', distribution_status:'all_authorized', anon_card_active:true, public_listing_active:false, listing_status:'active', is_archived:false};
  const context = {
    document:{getElementById:id=>elements[id]}, window:{}, console,
    esc:escape, CURRENT_PROFILE:{role:'admin'},
    DISTRIBUTION_CHANNELS:[{key:'facebook',label:'פייסבוק'},{key:'instagram',label:'אינסטגרם'},{key:'vip',label:'לקוחות VIP'},{key:'email_alerts',label:'דיוור במייל (לבעל העסק)'},{key:'whatsapp',label:'וואטסאפ'}],
    fmtMoney:String, agreementListBadge:()=>'', ACCESS_LEVEL_LABEL:{full:'גישה מלאה'},
    distributionGrantChanges:()=>[], queuePortalDistributionNotice(){}, sendBusinessDistributionNotices:async()=>{},
    distributionActor:()=> 'ברוך', distributionChannelError:error=>error.message,
  };
  context.window.supabaseClient = {
    from:table=>({select:()=>({eq:()=>({single:async()=>({data:{...business}})})})}),
    rpc:async(name,params)=>{calls.push({name,...params}); return {data:{enabled:params.p_enabled}};}
  };
  vm.createContext(context);
  vm.runInContext(source.replace('  window.BSDBusinessDistribution = {', '  window.testCenter = {makeRow, renderRow, setFlag, saveRow, rows, filter};\n  window.BSDBusinessDistribution = {'), context);
  return {...context.window.testCenter,elements,business,calls};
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

function agreementContext(allowed=true,signed=false){
  const business={id:'biz-1',agreement_status:signed?'יש הסכם חתום':'אין הסכם',owner_name:'בעל העסק',owner_phone:'0541234567',internal_name:'שם העסק'};
  const field={value:business.agreement_status};
  const form={dataset:{bizId:business.id}};
  const calls=[];
  const context={ALL_BIZ:[business],ARCHIVED_BIZ:[],canSendAgreement:()=>allowed,toast:message=>calls.push({message}),renderTable(){},URLSearchParams,
    document:{getElementById:id=>id==='bizForm'?form:field,querySelector:()=>null},
    BIZ_DIRTY_BASE:{agreement_status:'אין הסכם',notes:'הערה קודמת'},
    window:{BSD_CONFIG:{},open:(url,target)=>calls.push({url,target}),supabaseClient:{from:()=>({update:patch=>({eq:async()=>{calls.push({patch});return {};}})})}}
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
