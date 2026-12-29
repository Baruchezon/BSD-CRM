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
  root.MatrixPortfolio=Object.freeze({bands,includes,counts,primary,icon:key=>icons[key]||icons.all});
})(globalThis);
