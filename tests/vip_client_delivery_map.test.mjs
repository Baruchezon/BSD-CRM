import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const script = fs.readFileSync(new URL('../js/vip-delivery-map.js', import.meta.url), 'utf8');
class Node {
  constructor() { this.children=[]; this.attributes={}; this.dataset={}; this.isConnected=true; }
  set textContent(s) { this.text=s; this.children=[]; }
  get textContent() { return this.text; }
  set innerHTML(s) { this.html=s; this.children=[]; }
  get innerHTML() { return this.html; }
  addEventListener() {}
  setAttribute(k,v) { this.attributes[k]=v; }
  append(...nodes) { this.children.push(...nodes); }
}
function fixture() {
  const common = new Node();
  const context = { window:{},document:{ getElementById:()=>common,createElement:()=>new Node() } };
  vm.runInNewContext(script,context);
  const status=new Node(), body=new Node(), container=new Node();
  const buttons=[], details=[];
  Object.defineProperty(body,'innerHTML',{set(html){
    this.html=html; buttons.length=details.length=0;
    for(const match of html.matchAll(/data-card-pair="(\d+)"/g)){
      const btn=new Node(), detail=new Node();btn.dataset.cardPair=match[1];detail.hidden=true;
      buttons.push(btn);details.push(detail);
    }
  },get(){return this.html;}});
  body.querySelectorAll=()=>buttons;
  body.querySelector=query=>details[Number(query.split('-').pop())];
  container.querySelector=query=>query.includes('status')?status:body;
  const pairs=[
    {subscriber_id:'other',business_number:'0',business_name:'OTHER_PRIVATE',send_count:1,last_sent_at:'2026-12-27T08:00:00Z'},
    {subscriber_id:'a',business_number:'2',business_name:'מאפייה',send_count:51,last_sent_at:'2026-12-25T08:00:00Z'},
    {subscriber_id:'a',business_number:'1',business_name:'<img src=x> חנות',send_count:1,last_sent_at:'2026-12-26T08:00:00Z'}
  ];
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let fail=false, detailFail=false;
  const requests=[];
  const map=context.window.BSDVIPDeliveryMap.create({escape,onSummary:()=>{},request:async p=>{
    requests.push(p);
    if(!p.p_subscriber_id){if(fail)throw Error('offline');return {pairs};}
    if(detailFail)throw Error('offline');
    return {deliveries:[{sent_at:'2026-12-25T08:00:00Z',subject:'<b>נושא</b>',file_name:'תקציר.pdf'}]};
  }});
  return { buttons,details,status,body,requests,show:(id='a')=>map.renderSubscriber(container,{id,first_name:'לקוח',last_name:'בדיקה'},false),fail:v=>fail=v,detailFail:v=>detailFail=v };
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('subscriber card scopes and orders confirmed delivery pairs, keeps RTL tree, escapes names, and opens exact pair details',async()=>{
  const f=fixture(); await f.show();
  assert.equal(f.buttons.length,2);
  assert.match(f.body.html,/dir="rtl".*vip-map-diagram vip-map-reverse/);
  assert.match(f.body.html,/לקוח בדיקה/);
  assert.doesNotMatch(f.body.html,/OTHER_PRIVATE|<img/);
  assert(f.body.html.indexOf('חנות') < f.body.html.indexOf('מאפייה'));
  assert.match(f.body.html,/נשלח לאחרונה/);
  f.buttons[0].onclick();await tick();
  assert.equal(f.details[0].hidden,false);
  assert.equal(f.requests.at(-1).p_subscriber_id,'a');
  assert.equal(f.requests.at(-1).p_business_number,'1');
  assert.match(f.details[0].html,/תקציר\.pdf/);
  assert.match(f.details[0].html,/&lt;b&gt;נושא&lt;\/b&gt;/);
  f.buttons[0].onclick();
  assert.equal(f.details[0].hidden,true);
  f.buttons[1].onclick();await tick();
  const pager=f.details[1].children.at(-1);
  assert.equal(pager.children[0].disabled,true);
  await pager.children[1].onclick();
  assert.equal(f.requests.at(-1).p_offset,50);
  assert.equal(f.details[1].children.at(-1).children[1].disabled,true);
});
test('empty and failed histories are distinct, and retry loads live data',async()=>{
  const f=fixture();await f.show('empty');
  assert.match(f.body.html,/עדיין לא נמצאו/);
  assert.equal(f.buttons.length,0);
  f.fail(true);await f.show();
  assert.match(f.status.text,/לא ניתן לטעון/);
  assert.equal(f.body.html,'');
  f.fail(false);await f.status.children[0].onclick();
  assert.equal(f.buttons.length,2);
  f.detailFail(true);f.buttons[0].onclick();await tick();
  assert.match(f.details[0].text,/לא נטענו/);
  f.detailFail(false);await f.details[0].children[0].onclick();
  assert.match(f.details[0].html,/תקציר\.pdf/);
});
test('card integrates without replacing the roster or its existing row click action',()=>{
  const html=fs.readFileSync(new URL('../site-buyers.html',import.meta.url),'utf8');
  assert.match(html,/class="lead-row\$\{open/);
  assert.match(html,/const open = \(\) => openDetail\(row.getAttribute\('data-id'\)\)/);
  assert.match(html,/deliveryMap\.renderSubscriber\(document.getElementById\('vipClientMap'\), row, sample\)/);
  assert(html.indexOf('id="vipClientMap"') < html.indexOf('הערות מהטופס'));
});
