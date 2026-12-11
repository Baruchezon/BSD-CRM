// Connect360 International - daily exchange-rate sync (11.12.2026)
// Source: Bank of Israel official representative rates (free public API, no key).
// Called by pg_cron (x-fx-token header) or by an admin from i18n-admin.html (user JWT).
// Never overwrites amounts anywhere; only adds a row per currency per rate date.
import { createClient } from "jsr:@supabase/supabase-js@2";

const BOI_URL = "https://boi.org.il/PublicApi/GetExchangeRates";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-fx-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

function israelDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date(iso));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  // --- auth: cron token or admin user ---
  let triggeredBy = "";
  const token = req.headers.get("x-fx-token");
  if (token) {
    const { data } = await db.from("fx_sync_auth").select("token").eq("id", true).single();
    if (!data || data.token !== token) return json({ ok: false, error: "unauthorized" }, 401);
    triggeredBy = "cron";
  } else {
    const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(jwt);
    if (!u?.user) return json({ ok: false, error: "unauthorized" }, 401);
    const { data: p } = await db.from("profiles").select("role,status").eq("id", u.user.id).single();
    if (!p || p.role !== "admin" || p.status !== "active") return json({ ok: false, error: "admin_only" }, 403);
    triggeredBy = "admin:" + u.user.id;
  }

  try {
    const { data: cur } = await db.from("currencies").select("code").eq("is_active", true).neq("code", "ILS");
    const wanted = new Set((cur || []).map((c: { code: string }) => c.code));
    const res = await fetch(BOI_URL, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error("Bank of Israel HTTP " + res.status);
    const body = await res.json();
    const list = Array.isArray(body?.exchangeRates) ? body.exchangeRates : [];
    const rows = list
      .filter((x: any) => wanted.has(x.key) && Number(x.currentExchangeRate) > 0 && Number(x.unit) > 0 && x.lastUpdate)
      .map((x: any) => ({
        currency_code: x.key,
        rate_date: israelDate(x.lastUpdate),
        rate_to_ils: Number((Number(x.currentExchangeRate) / Number(x.unit)).toFixed(6)),
        source: "Bank of Israel representative rate",
        source_updated_at: new Date(x.lastUpdate).toISOString(),
        fetched_at: new Date().toISOString(),
      }));
    const missing = [...wanted].filter((c) => !rows.some((r: any) => r.currency_code === c));
    if (!rows.length) throw new Error("no rates returned for " + [...wanted].join(","));
    const { error } = await db.from("fx_rates").upsert(rows, { onConflict: "currency_code,rate_date" });
    if (error) throw error;
    const msg = rows.map((r: any) => `${r.currency_code}=${r.rate_to_ils} (${r.rate_date})`).join(", ") +
      (missing.length ? " | missing: " + missing.join(",") : "");
    await db.from("fx_sync_log").insert({ ok: missing.length === 0, rates_saved: rows.length, message: msg, triggered_by: triggeredBy });
    return json({ ok: true, saved: rows.length, rates: rows, missing });
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    await db.from("fx_sync_log").insert({ ok: false, rates_saved: 0, message: msg, triggered_by: triggeredBy });
    // last valid rates stay in fx_rates untouched; UI marks them stale by date
    return json({ ok: false, error: msg }, 502);
  }
});
