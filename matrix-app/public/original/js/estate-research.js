/* Use only location fields. Geocoding coordinates are transient, never stored.
   ArcGIS point intersections are leads for human review, never a legal determination. */
(function (root) {
  "use strict";
  const parcels =
    "https://services8.arcgis.com/JcXY3lLZni6BK4El/arcgis/rest/services/חלקות/FeatureServer/0";
  const plans =
    "https://ags.iplan.gov.il/arcgisiplan/rest/services/PlanningPublic/";
  const locator =
    "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates";
  const simplify = (x) =>
    String(x || "")
      .replace(/^רחוב\s+/, "")
      .replace(/[^\p{L}\d]/gu, "")
      .replace(/יי/g, "י")
      .toLowerCase();
  const cityKey = v => simplify(v).replace(/^תלאביב(?:יפו)?$/, "תלאביביפו");
  async function point(p, get) {
    if (!p.street || !p.house || !p.city) return null;
    const r = await get(locator, {
      SingleLine: p.street + " " + p.house + ", " + p.city,
      countryCode: "ISR", locationType: "rooftop", maxLocations: 5,
      outFields: "Addr_type,City,StName,AddNum,Country",
    });
    if (!Array.isArray(r.candidates)) throw Error("shape");
    const valid = r.candidates.filter(c => {
      const a = c?.attributes;
      return a && Number.isFinite(c.score) && c.score >= 94 &&
        a.Country === "ISR" && a.Addr_type === "PointAddress" &&
        cityKey(a.City) === cityKey(p.city) &&
        simplify(a.StName) === simplify(p.street) &&
        simplify(a.AddNum) === simplify(p.house) &&
        israelPoint([c.location?.x,c.location?.y]);
    });
    if(valid.length>1)throw Error("ambiguous_address");
    return valid.length === 1 ? [valid[0].location.x, valid[0].location.y] : null;
  }
  const israelPoint = pt => Array.isArray(pt) && pt.length===2 &&
    pt.every(Number.isFinite) && pt[0]>=34 && pt[0]<=36 && pt[1]>=29 && pt[1]<=34;
  // Midpoint of the longest interior segment through a cadastral polygon.
  function interior(rings) {
    const ys = rings.flat().map((p) => p[1]);
    const low = Math.min(...ys),
      high = Math.max(...ys);
    let width = 0,
      best = null;
    for (let i = 1; i < 10; i++) {
      const y = low + ((high - low) * i) / 10,
        xs = [];
      for (const ring of rings)
        for (let j = 1; j < ring.length; j++) {
          const [x1, y1] = ring[j - 1],
            [x2, y2] = ring[j];
          if (y1 > y !== y2 > y)
            xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
        }
      xs.sort((a, b) => a - b);
      for (let k = 1; k < xs.length; k += 2)
        if (xs[k] - xs[k - 1] > width) {
          width = xs[k] - xs[k - 1];
          best = [(xs[k] + xs[k - 1]) / 2, y];
        }
    }
    return best;
  }
  const spatial = (pt) => ({
    geometry: pt.join(","),
    inSR: 4326,
    geometryType: "esriGeometryPoint",
    spatialRel: "esriSpatialRelIntersects",
    returnGeometry: false,
  });
  async function research(p, get, basis = "auto") {
    const result = { state: "review", entries: [], issues: [] };
    if (p.market !== "IL") return { ...result, state: "foreign" };
    const fault = state => ({ state, entries: [], issues: [] });
    if (typeof get !== "function") return fault("unavailable");
    const ids = /^\d{1,8}$/.test(p.block) && /^\d{1,8}$/.test(p.parcel) && +p.block>0 && +p.parcel>0;
    const hasAddress=!!(p.street&&p.house&&p.city);
    if ((p.block||p.parcel)&&!ids) return fault("address");
    if ((basis==="address"&&!hasAddress)||(basis==="parcel"&&!ids)||(!ids&&!hasAddress)) return fault("address");
    let pt=null;
    const fields="GUSH_NUM,PARCEL,GUSH_SUFFI,LOCALITY_N,LEGAL_AREA,STATUS_TEX,SYS_DATE";
    const checkCad=data=>{
      if (!Array.isArray(data?.features)) throw Error("shape");
      if (data.exceededTransferLimit || data.features.length!==1) return null;
      return data.features[0];
    };
    try {
      // If an exact address exists, require its point-to-parcel match even when
      // the stored identifiers are also present. Never choose one conflicting source.
      if (hasAddress) {
        try{pt=await point(p,get)}catch(e){
          if(e.message==="ambiguous_address")return fault("ambiguous");
          return {...fault("unavailable"),addressLookup:"unavailable"};
        }
        if(!pt)return {...fault("address"),addressLookup:"no_exact_match"};
      }
      const loc=pt ? checkCad(await get(parcels+"/query",{...spatial(pt),outFields:fields})) : null;
      if(pt&&!loc)return fault("ambiguous");
      const byId=ids ? checkCad(await get(parcels+"/query",{
        where:"GUSH_NUM="+Number(p.block)+" AND PARCEL="+Number(p.parcel),
        outSR:4326,returnGeometry:!pt,outFields:fields,
      })) : null;
      if(ids&&!byId)return fault("ambiguous");
      const a=(loc||byId)?.attributes, b=byId?.attributes;
      const valid=x=>x&&Number.isInteger(x.GUSH_NUM)&&x.GUSH_NUM>0&&Number.isInteger(x.PARCEL)&&x.PARCEL>0&&x.GUSH_SUFFI===0&&typeof x.LOCALITY_N==="string"&&!!cityKey(x.LOCALITY_N);
      if(!valid(a)||(ids&&!valid(b)))return fault("conflict");
      if((p.city&&cityKey(a.LOCALITY_N)!==cityKey(p.city))||
        (ids&&(a.GUSH_NUM!==Number(p.block)||a.PARCEL!==Number(p.parcel)||b.GUSH_NUM!==a.GUSH_NUM||b.PARCEL!==a.PARCEL||cityKey(b.LOCALITY_N)!==cityKey(a.LOCALITY_N))))return fault("conflict");
      result.cad={block:a.GUSH_NUM,parcel:a.PARCEL,suffix:0,city:a.LOCALITY_N,
        area:Number.isFinite(a.LEGAL_AREA)?a.LEGAL_AREA:undefined,status:typeof a.STATUS_TEX==="string"?a.STATUS_TEX.slice(0,200):undefined,
        updated:Number.isFinite(a.SYS_DATE)?a.SYS_DATE:undefined,byId:!hasAddress&&ids};
      if(!pt){
        const rings=byId.geometry?.rings;
        if(!Array.isArray(rings)||!rings.length||rings.flat().length>30000||
           !rings.every(r=>Array.isArray(r)&&r.length>=4&&r.every(israelPoint)))return fault("ambiguous");
        pt=interior(rings);
      }
      if(!israelPoint(pt))return fault("ambiguous");
    } catch { return fault("unavailable"); }
    // A parcel can have several addresses. Do not infer an exact address from
    // a representative interior point. The saved input remains authoritative.
    const layers = [
      "Xplan/MapServer/1",
      "Xplan/MapServer/4",
      "gvulot_retzef/MapServer/3",
      "Xplan_77_78/MapServer/1",
    ];
    const outputs = await Promise.all(
      layers.map(async (key, i) => {
        try {
          const data = await get(plans + key + "/query", {
            ...spatial(pt),
            outFields: "*",
          });
          if (!Array.isArray(data.features)||data.features.some(x=>!x?.attributes||typeof x.attributes!=="object"||Array.isArray(x.attributes)))throw Error("shape");
          if (data.exceededTransferLimit || data.features.length > 75)
            result.issues.push("limit");
          return data.features.slice(0, 75).map((x) => x.attributes);
        } catch {
          result.issues.push(["planStage", "usage", "zone", "77/78"][i]);
          return [];
        }
      }),
    );

    result.authority = outputs[2]
      .map((a) => a.MT_Heb)
      .filter(x=>typeof x==="string"&&x.length<=200)
      .join(", ");
    const map = new Map();
    for (const i of [0, 3, 1])
      for (const a of outputs[i]) {
        if (!["number","string"].includes(typeof a.pl_number)||!String(a.pl_number).trim()||String(a.pl_number).length>100) continue;
        const key = [a.pl_number, a.pl_id, i === 3].join("/");
        if (!map.has(key))
          map.set(key, {
            number: a.pl_number,
            name: typeof a.pl_name==="string"?a.pl_name.slice(0,300):undefined,
            status: typeof (a.internet_short_status||a.station_desc)==="string"?(a.internet_short_status||a.station_desc).slice(0,200):undefined,
            updated: Number.isFinite(a.last_update_date)?a.last_update_date:undefined,
            special: i === 3,
            uses: [],
            url: /^https:\/\/mavat\.iplan\.gov\.il\//.test(a.pl_url)
              ? a.pl_url
              : undefined,
          });
        if (typeof a.mavat_name==="string"&&a.mavat_name.length<=200)
          map
            .get(key)
            .uses.push([a.mavat_name, typeof a.num==="number"||typeof a.num==="string"?String(a.num).slice(0,100):""].filter(Boolean).join(" · "));
      }
    result.entries = Array.from(map.values()).slice(0, 85);
    if (map.size > 85) result.issues.push("limit");
    return result;
  }
  async function saved(asset,basis="auto"){
    if(!asset || !/^[a-f0-9-]{36}$/i.test(asset.id||"") || !Number.isInteger(Number(asset.rev)))throw Error("asset");
    const res=await fetch("/api/estate/"+encodeURIComponent(asset.id)+"/research-address",{
      method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({revision:Number(asset.rev),basis}),redirect:"error",signal:AbortSignal.timeout(65000)
    });
    if(res.status===409)return {state:"stale",entries:[],issues:[]};
    if(!res.ok)throw Error("unavailable");
    const out=await res.json();
    if(out.revision!==Number(asset.rev))return {state:"stale",entries:[],issues:[]};
    return out;
  }
  const api = { research, saved, interior, parcels, plans, locator };
  if (typeof module !== "undefined") module.exports = api;
  else root.EstateResearch = { saved };
})(globalThis);
