"use strict";
const assert = require("node:assert/strict"),
  D = require("../js/estate-catalog"),
  R = require("../js/estate-research");
const a = {
  city: "הרצליה",
  type: "homeType",
  subtype: "flat",
  planStage: "effective",
  permitStage: "fees",
  formStage: "unknown",
  origin: "agent",
  market: "IL",
  currency: "ILS",
  offered: true,
  price: 2200000,
  deal: "full",
  rooms: 3,
  size: 85,
};
const b = {
  city: "נתניה",
  areas: "הרצליה, תל אביב",
  type: "homeType",
  market: "IL",
  currency: "ILS",
  budget: 2300000,
  minSize: 80,
  minRooms: 3,
  deal: "full",
};
const test = (q, p = a, kind = "asset") => {
  const r = { title: "בדיקת מערכת", kind, payload: p };
  return D.query(q)(
    r,
    D.index(r, (x) => D.dictionary[x]?.[0] || x),
  );
};
assert(test("תמצא לי את כל דירות המגורים באזור הרצליה עם תב״ע לפני היתר"));
assert(!test("בלי תבע"));
assert(!test("עם היתר"));
assert(!test("עם טופס 4"));
assert(!test("בלי טופס 4"));
assert(!test("בלי תבע", { ...a, planStage: "unknown" }));
assert(
  test("קרקעות בהרצליה בלי תבע", { ...a, type: "land", planStage: "noPlan" }),
);
assert(test("טופס ארבע", { ...a, formStage: "form4" }));
assert(test("054 123 45", { phone: "+972 54 123 4567" }, "investor"));
assert(test("97254123", { phone: "0541234567" }, "agent"));
assert(test("בדיק"));
assert(D.match(a, b));
assert(!D.match({ ...a, offered: false }, b));
for (const v of [
  { areas: "חיפה" },
  { budget: 1 },
  { minRooms: 4 },
  { minSize: 90 },
  { deal: "partner" },
  { subtype: "villa" },
  { permitStage: "issued" },
  { currency: "USD" },
])
  assert(!D.match(a, { ...b, ...v }));
assert.deepEqual(
  R.interior([
    [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
      [0, 0],
    ],
  ])[0],
  1,
);
for (const [k, vs] of Object.entries(D.groups))
  for (const v of vs)
    assert(
      v in D.dictionary ||
        ["agent", "retail", "homeType", "industrial", "land"].includes(v),
      v,
    );
(async () => {
  const log = [];
  global.fetch = async (url) => {
    log.push(url);
    const features = url.includes("FeatureServer")
      ? [
          {
            attributes: { GUSH_NUM: 1, PARCEL: 7, LOCALITY_N: "הרצליה" },
            geometry: {
              rings: [
                [
                  [1, 1],
                  [3, 1],
                  [3, 3],
                  [1, 3],
                  [1, 1],
                ],
              ],
            },
          },
        ]
      : [];
    return { ok: true, json: async () => ({ features }) };
  };
  const p = {
    ...a,
    block: "1",
    parcel: "7",
    ownerName: "SECRET",
    ownerPhone: "SECRET",
  };
  assert.equal((await R.research(p)).state, "review");
  assert.equal(log.filter(url=>url.includes('/reverseGeocode?')).length,1);
  assert.equal(log.filter(url=>!url.includes('/reverseGeocode?')).length,5);
  assert.equal(log.filter(url=>url.includes('/FeatureServer/')).length,1);
  assert(!log.join("").includes("SECRET"));
  assert.equal(
    (await R.research({ ...p, city: "עיר אחרת" })).state,
    "conflict",
  );
  assert.equal((await R.research({ ...p, market: "GR" })).state, "foreign");
  global.fetch = async () => {
    throw Error("Offline");
  };
  assert.equal((await R.research(p)).state, "unavailable");
  console.log(
    "Catalog, filters, buyer matching and geographic safeguards passed",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
