const assert = require("node:assert/strict");
const { finance, match, grade, ready } = require("../js/estate-core.js");
const a = {
  price: 2400000,
  rent: 12000,
  expenses: 1500,
  costs: 120000,
  loan: 1200000,
  rate: 5,
  years: 20,
  empty: 0,
};
for (const rate of [0, 0.01, 3.9, 5, 12, 16.548])
  for (const years of [1, 10, 20, 30])
    for (const loan of [0, 1200000, 550360.27]) {
      const x = finance({ ...a, rate, years, loan });
      let pv = 0;
      for (let k = 1; k <= 12 * years; k++) pv += Math.pow(1 + rate / 1200, -k);
      const pay = loan / pv;
      for (const [v, w] of [
        [x.payment, pay],
        [x.interest, pay * 12 * years - loan],
        [x.cashflow, 10500 - pay],
        [x.equity, 2520000 - loan],
        [x.annual, 126000],
        [x.gross, 6],
        [x.net, 5],
      ])
        assert(Math.abs(v - w) < 0.0001);
    }
for (const bad of [
  { price: 0 },
  { rent: "" },
  { empty: 13 },
  { years: 1.5 },
  { loan: 3000000 },
  { costs: null },
])
  assert.equal(finance({ ...a, ...bad }), null);
assert.equal(finance({ ...a, empty: 2 }).annual, 102000);
const p = {
    market: "IL",
    currency: "ILS",
    price: 300,
    type: "office",
    offered: true,
    city: "X",
  },
  b = { ...p, budget: 300 };
assert(match(p, b));
for (const diff of [
  { offered: false },
  { price: 301 },
  { currency: "EUR" },
  { city: "y" },
  { market: "GR" },
])
  assert(!match({ ...p, ...diff }, b));
assert.equal(grade({ value: "a", grade: "verified" }), "pending");
assert(!ready([]));
assert(!ready([{ payload: { value: "b", grade: "estimate" } }]));
console.log("Finance, matching and source guards passed");
