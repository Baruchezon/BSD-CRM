/* Display-only classification: no record changes, no assumed yield. */
(function(root){
  "use strict";
  const bands=Object.freeze(["all","land","renewal","income","homes"]);
  const icons=Object.freeze({all:"building-2",land:"map",renewal:"layers",income:"chart-no-axes-combined",homes:"building-2"});
  function includes(record,key){
    const p=record?.payload||{};
    switch(key){
      case "all":return !!record&&record.kind==="asset";
      case "land":return record?.kind==="asset"&&p.type==="land";
      case "renewal":return record?.kind==="asset"&&p.type==="renewal";
      case "income":return record?.kind==="asset"&&(["retail","industrial"].includes(p.type)||(p.type==="homeType"&&(Number(p.rent)>0||["lease","longLease"].includes(p.deal))));
      case "homes":return record?.kind==="asset"&&p.type==="homeType";
      default:return false;
    }
  }
  function counts(records){
    return Object.fromEntries(bands.map(key=>[key,records.filter(r=>includes(r,key)).length]));
  }
  function primary(record){
    return ["land","renewal","homes","income"].find(key=>includes(record,key))||"all";
  }
  const clean=x=>typeof x==='string'?x.trim():'';
  function address(record){
    const p=record?.payload||{};
    const street=[p.street,p.house!=null?String(p.house):''].map(clean).filter(Boolean).join(' ');
    return [street,clean(p.city)].filter(Boolean).join(' ')||clean(record?.title)||clean(record?.reference_code);
  }
  function source(record,lookup,translate){
    const p=record?.payload||{},o=clean(p.origin),contact=p.intake?.origin===o?clean(p.intake.contact):'';
    const broker=o==='agent'&&p.agentId?lookup(p.agentId):null;
    const name=o==='agent'?(clean(broker?.title)||contact):o==='owner'?(clean(p.ownerName)||contact):o==='internal'||o==='web'?'':clean(p.referrer)||contact;
    if(!name)return {key:'',name:'',label:''};
    // Only mapped, explicitly selected origins identify roles; unknown/other are not inferred from names.
    const known=['agent','owner','friend','client','developer'].includes(o);
    return {key:o==='agent'&&p.agentId?'agent:'+p.agentId:o+':'+name,name,label:known?name+' ('+translate(o)+')':name};
  }
  function sortSources(records,getSource,ascending=true){
    return records.slice().sort((a,b)=>{const x=getSource(a).name,y=getSource(b).name;if(!x||!y)return x?-1:y?1:0;return x.localeCompare(y,'he')*(ascending?1:-1)});
  }
  root.MatrixPortfolio=Object.freeze({bands,includes,counts,primary,address,source,sortSources,icon:key=>icons[key]||icons.all});
})(globalThis);
