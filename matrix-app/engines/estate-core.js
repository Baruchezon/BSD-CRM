(function (root) {
  "use strict";
  const numeric = (x) =>
    typeof x === "number" || (typeof x === "string" && x.trim() !== "")
      ? Number(x)
      : NaN;
  function finance(data) {
    const [p, r, c, e, l, a, y, v] = [
      "price",
      "rent",
      "costs",
      "expenses",
      "loan",
      "rate",
      "years",
      "empty",
    ].map((k) => numeric(data[k]));
    if (
      ![p, r, c, e, l, v].every(
        (x) => Number.isFinite(x) && x >= 0 && x <= 1e12,
      ) ||
      !p ||
      v > 12 ||
      l > p + c
    )
      return null;
    if (
      l &&
      (!(a >= 0 && a <= 100) || !Number.isInteger(y) || y < 1 || y > 100)
    )
      return null;
    const n = l ? 12 * y : 0,
      i = l ? a / 1200 : 0;
    const payment = !l
      ? 0
      : i
        ? (l * i) / -Math.expm1(-n * Math.log1p(i))
        : l / n;
    const annual = r * (12 - v) - e * 12;
    return {
      gross: ((r * 12) / p) * 100,
      net: (annual / (p + c)) * 100,
      annual,
      payment,
      equity: p + c - l,
      interest: i ? Math.max(0, payment * n - l) : 0,
      cashflow: annual / 12 - payment,
    };
  }
  function match(a, b) {
    const norm = (s) =>
      String(s || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
    return !!(
      a.market &&
      a.market === b.market &&
      a.currency &&
      a.currency === b.currency &&
      a.type &&
      a.type === b.type &&
      numeric(a.price) > 0 &&
      numeric(a.price) <= numeric(b.budget) &&
      (!norm(b.city) || norm(b.city) === norm(a.city)) &&
      a.offered === true
    );
  }
  function grade(x) {
    if (!String(x?.value || "").trim() || x.grade === "missing")
      return "missing";
    if (
      x.grade === "verified" &&
      x.checked === true &&
      x.source?.trim() &&
      x.asof &&
      x.asof <= today()
    )
      return "verified";
    return x.grade === "estimate" ? "estimate" : "pending";
  }
  function today() {
    return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem" })
      .format(new Date())
      .split("/")
      .reverse()
      .join("-");
  }
  function ready(rows) {
    return (
      rows.length > 0 && rows.every((r) => grade(r.payload) === "verified")
    );
  }
  const api = { finance, match, grade, today, ready };
  if (typeof module !== "undefined") module.exports = api;
  else root.EstateCore = api;
})(globalThis);

