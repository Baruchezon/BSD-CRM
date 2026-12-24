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
  async function get(base, args) {
    const res = await fetch(
      base + "?" + new URLSearchParams({ ...args, f: "json" }),
      {
        credentials: "omit",redirect:"error",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(8500),
      },
    );
    if (!res.ok) throw Error("unavailable");
    const obj = await res.json();
    if (obj.error) throw Error("service");
    return obj;
  }
  async function point(p) {
    if (!p.street || !p.house || !p.city) return null;
    const r = await get(locator, {
      SingleLine: p.street + " " + p.house + ", " + p.city,
      countryCode: "ISR",
      locationType: "rooftop",
      maxLocations: 5,
      outFields: "Addr_type,City,StName,AddNum,Country",
    });
    const valid = r.candidates.filter((c) => {
      const a = c.attributes;
      return (
        c.score >= 94 &&
        a.Country === "ISR" &&
        a.Addr_type === "PointAddress" &&
        cityKey(a.City) === cityKey(p.city) &&
        simplify(a.StName) === simplify(p.street) &&
        simplify(a.AddNum) === simplify(p.house)
      );
    });
    return valid.length === 1
      ? [valid[0].location.x, valid[0].location.y]
      : null;
  }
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
  // A reverse match must resolve back to the original cadastral parcel.
  async function reverse(pt, cad, p) {
    const {address:a}=await get(locator.replace("findAddressCandidates","reverseGeocode"),{
      location:pt.join(","),featureTypes:"PointAddress",locationType:"rooftop",langCode:"HEB"
    });
    if(a?.Addr_type!=="PointAddress" || !a.Address || !a.City || (a.CountryCode && a.CountryCode!=="ISR"))return;
    const m=a.Address.match(/^(.+?)\s+(\d+[א-תa-zA-Z]?)$/);
    if(!m || cityKey(cad.city)!==cityKey(a.City))return;
    const candidate={street:m[1],house:m[2],city:a.City};
    if(Object.keys(candidate).some(k=>p[k] && (k==="city"?cityKey:simplify)(p[k])!==(k==="city"?cityKey:simplify)(candidate[k])))return;
    const check=await point(candidate);
    if(!check)return;
    const data=await get(parcels+"/query",{...spatial(check),outFields:"GUSH_NUM,PARCEL,GUSH_SUFFI"});
    const v=data.features?.[0]?.attributes;
    if(!data.exceededTransferLimit && data.features?.length===1 && v?.GUSH_NUM===cad.block &&
       v.PARCEL===cad.parcel && v.GUSH_SUFFI===cad.suffix)return candidate;
  }
  async function research(p) {
    const result = { state: "review", entries: [], issues: [] };
    if (p.market !== "IL") return { ...result, state: "foreign" };
    const fault = (state) => ({ ...result, state });
    const ids = /^\d{1,8}$/.test(p.block) && /^\d{1,8}$/.test(p.parcel);
    let pt = null;
    try {
      if (!ids) pt = await point(p);
      if (!ids && !pt) return fault("address");
      const cad = await get(parcels + "/query", {
        ...(ids
          ? {
              where:
                "GUSH_NUM=" +
                Number(p.block) +
                " AND PARCEL=" +
                Number(p.parcel),
              outSR: 4326,
              returnGeometry: true,
            }
          : spatial(pt)),
        outFields: "*",
      });
      if (cad.features.length !== 1 || cad.exceededTransferLimit)
        return fault("ambiguous");
      const f = cad.features[0],
        a = f.attributes;
      if (
        !a.GUSH_NUM ||
        !a.PARCEL ||
        (ids && (a.GUSH_NUM != p.block || a.PARCEL != p.parcel)) ||
        (!ids &&
          ((p.block && p.block != a.GUSH_NUM) ||
            (p.parcel && p.parcel != a.PARCEL))) ||
        (a.LOCALITY_N && p.city && cityKey(a.LOCALITY_N) !== cityKey(p.city))
      )
        return fault("conflict");
      result.cad = {
        block: a.GUSH_NUM,
        parcel: a.PARCEL,
        suffix: a.GUSH_SUFFI,
        city: a.LOCALITY_N,
        area: a.LEGAL_AREA,
        status: a.STATUS_TEX,
        updated: a.SYS_DATE,
        byId: ids,
      };
      if (ids) pt = interior(f.geometry.rings);
      if (!pt || !pt.every(Number.isFinite)) return fault("ambiguous");
    } catch {
      return fault("unavailable");
    }
    const address=ids && (!p.street || !p.house) ? reverse(pt,result.cad,p).catch(()=>null) : null;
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
          if (data.exceededTransferLimit || data.features.length > 75)
            result.issues.push("limit");
          return data.features.slice(0, 75).map((x) => x.attributes);
        } catch {
          result.issues.push(["planStage", "usage", "zone", "77/78"][i]);
          return [];
        }
      }),
    );
    if(address)result.address=await address;
    result.authority = outputs[2]
      .map((a) => a.MT_Heb)
      .filter(Boolean)
      .join(", ");
    const map = new Map();
    for (const i of [0, 3, 1])
      for (const a of outputs[i]) {
        if (!a.pl_number) continue;
        const key = [a.pl_number, a.pl_id, i === 3].join("/");
        if (!map.has(key))
          map.set(key, {
            number: a.pl_number,
            name: a.pl_name,
            status: a.internet_short_status || a.station_desc,
            updated: a.last_update_date,
            special: i === 3,
            uses: [],
            url: /^https:\/\/mavat\.iplan\.gov\.il\//.test(a.pl_url)
              ? a.pl_url
              : undefined,
          });
        if (a.mavat_name)
          map
            .get(key)
            .uses.push([a.mavat_name, a.num].filter(Boolean).join(" · "));
      }
    result.entries = Array.from(map.values()).slice(0, 85);
    if (map.size > 85) result.issues.push("limit");
    return result;
  }
  const api = { research, interior, parcels, plans };
  if (typeof module !== "undefined") module.exports = api;
  else root.EstateResearch = api;
})(globalThis);

