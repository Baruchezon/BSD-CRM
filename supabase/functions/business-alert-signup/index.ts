import { exposurePayload } from '../_shared/exposure.ts';
// Business-alert signup for www.bsd-bbi.co.il.
// Deploy as business-alert-signup on zcdlegcvfirwzitfxjcs with verify_jwt
// enabled, after 20261113120000_business_alert_compliance.sql.
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY.
// Every email this function sends uses the subscriber From constant.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { createHmac } from "node:crypto";
import {
  RATE_LIMITS,
  alreadyRegisteredPlan,
  archiveSignupPlan,
  cleanText,
  isUnsubscribeToken,
  consentWritePayload,
  newUpdateNonce,
  appendLeadNotes,
  reactivationPlan,
  planSubscriberUpdate,
  planSubscriberWrite,
  validateSignup,
  errorMessage,
  verifyUpdateToken
} from "./logic.mjs";
import {
  INTERNAL_TO,
  MAIL_FROM,
  MAIL_REPLY_TO,
  internalAlertEmail,
  thankYouEmailHtml,
  thankYouEmailText,
  thankYouSubject,
  unsubscribeUrl,
  welcomeBackHtml,
  welcomeBackSubject,
  welcomeBackText
} from "./email.mjs";
import { buttonLink, isShortCode, shortLinksLive } from "../_shared/short-links.mjs";
import { hashInviteToken, inviteOpen } from "../_shared/business-alert-invite.mjs";
import { listUnsubscribeHeaders, unsubscribeHttpsUrl } from "../_shared/business-alert-mail.mjs";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!supabaseUrl || !serviceRoleKey) throw new Error("Supabase configuration is missing");
const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

const TABLE = "business_alert_subscribers";
const ATTEMPTS = "business_alert_signup_attempts";
const LOOKUP = "id, welcome_sent_at, welcome_back_sent_at, first_name, last_name, email, phone, phone9, unsubscribe_token, status, unsubscribed_at, unsubscribed_by, unsubscribe_reason, email_unsubscribed_at, whatsapp_unsubscribed_at, status_history, resubscribed_at, categories, subcategories, flags, budget_min, budget_max, budget_open, regions, looking_for, consent_email, consent_whatsapp, address_form, crm_lead_id, region, interests, notes, archived_at, archived_by, archive_reason, prev_status";

const allowedOrigins = new Set([
  "https://bsd-bbi.co.il",
  "https://www.bsd-bbi.co.il",
  "https://lively-wood-e2c6.baruch-ezon.workers.dev",
  "https://cursor-alerts-consent-unsubscribe-afca-lively-wood-e2c6.baruch-ezon.workers.dev"
]);

function cors(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin) ? origin : "https://www.bsd-bbi.co.il",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin"
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

function clientIp(req: Request) {
  const forwarded = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "";
  return cleanText(forwarded.split(",")[0], 64);
}

// 15.11.2026 lead audit stage 3 (Baruch approved 08:28 via Roman): test signups never reach
// Baruch's Gmail. A test is a +tag address on Baruch's Gmail, a reserved test domain, or a name
// marked «בדיקה»/is_test. Their mail goes to Resend's sink (accepted, reaches no mailbox).
const TEST_SINK = "delivered@resend.dev";
export function isTestEmail(email: unknown) {
  return /^baruch\.ezon\+[^@]*@gmail\.com$/i.test(String(email || "").trim())
    || /@(example\.(com|org|net)|test\.local|resend\.dev)$/i.test(String(email || "").trim());
}
export function isTestSignup(row: Record<string, unknown> | null | undefined, body?: Record<string, unknown>) {
  if (!row) return false;
  if (body && (body.is_test === true || body.is_test === "true")) return true;
  if (isTestEmail(row.email)) return true;
  return /(^|[^a-z_])is_test([^a-z_]|$)|בדיקה/i.test(`${row.first_name || ""} ${row.last_name || ""}`);
}

// Stage 4: every subscriber is linked to a CRM lead by phone (existing card, else a new
// website lead for Baruch to classify). Never throws: signup must not fail because of it.
async function linkSubscriberToCrm(subscriberId: string, row: Record<string, unknown>, isTest: boolean) {
  try {
    const { data: sub } = await supabase.from(TABLE).select("crm_lead_id, buyer_id, lead_id, owner_id, referred_by_agent_id, referred_by_agent_name, original_source").eq("id", subscriberId).maybeSingle();
    if (!sub || sub.crm_lead_id) return;
    let leadId = (sub.buyer_id || sub.lead_id || null) as string | null;
    const p9 = String(row.phone9 || "").replace(/\D/g, "").slice(-9);
    if (!leadId && p9.length === 9) {
      const { data } = await supabase.rpc("website_lead_find_by_phone9", { p_phone9: p9, p_is_test: isTest });
      const hit = Array.isArray(data) ? data[0] : data;
      if (hit?.id) {
        const { data: candidate } = await supabase.from('leads').select('id,created_by,handled_by').eq('id',hit.id).maybeSingle();
        if (!sub.owner_id || candidate?.created_by === sub.owner_id || candidate?.handled_by === sub.owner_id) leadId = hit.id;
      }
    }
    if (!leadId) {
      const { data: admin } = await supabase.from("profiles").select("id").eq("email", "baruch@bsd-bbi.co.il").maybeSingle();
      const fullName = [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || null;
      const interests = [row.categories, row.subcategories, row.regions].flat().filter(Boolean).join(", ");
      const { data: lead, error } = await supabase.from("leads").insert({
        type: "buyer",
        first_name: row.first_name || null,
        last_name: row.last_name || null,
        full_name: isTest ? `${fullName || "QA"} (is_test)` : fullName,
        is_test: isTest,
        ...(isTest ? {is_archived:true,archive_reason:"is_test",archived_at:new Date().toISOString()} : {}),
        phone: row.phone || null,
        email: row.email || null,
        source: isTest ? "is_test" : "הרשמה לעדכונים באתר",
        status: "חדש",
        website_intake_stage: isTest ? null : "new",
        website_purpose_guess: "נרשם לעדכונים על עסקים למכירה",
        website_inquiry_kind: "buyer",
        lead_side: "buyer",
        lead_side_source: "alert_signup",
        agreement_status: "אין הסכם",
        created_by: sub.owner_id || admin?.id || null,
        handled_by: sub.owner_id || admin?.id || null,
        referred_by_agent_id: sub.referred_by_agent_id,
        referred_by_agent_name: sub.referred_by_agent_name,
        original_source: sub.original_source || String(row.source || 'הרשמה לעדכונים באתר'),
        source_src: "business-alert-signup",
        notes: `[נרשם לעדכונים על עסקים למכירה]\n${interests ? `תחומים/אזורים: ${interests}\n` : ""}${row.budget_max ? `תקציב עד: ${row.budget_max}\n` : ""}${row.notes ? `הערות: ${row.notes}` : ""}`.trim(),
      }).select("id").single();
      if (error) { console.error("CRM lead for subscriber not created", error.message); return; }
      leadId = lead?.id ?? null;
    }
    if (leadId) {
      const { error } = await supabase.from(TABLE).update({ crm_lead_id: leadId }).eq("id", subscriberId).is("crm_lead_id", null);
      if (error) console.error("subscriber CRM link not stored", error.message);
    }
  } catch (error) {
    console.error("subscriber CRM link failed", error instanceof Error ? error.message : String(error));
  }
}

async function markTestSubscriber(subscriberId: string) {
  const { error } = await supabase.from(TABLE).update({ is_test: true, test_note: "סומן אוטומטית כבדיקה (מייל/שם בדיקה)" })
    .eq("id", subscriberId).or("is_test.is.null,is_test.eq.false");
  if (error) console.error("test flag not stored", error.message);
}

async function sendEmail(to: string, subject: string, html: string, text?: string, headers?: Record<string, string>, from: string = MAIL_FROM) {
  const language=await supabase.rpc('bsd_english_contact',{p_email:to});
  if(language.error||language.data!==false)return {sent:false,error:'english_review_required'};
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) {
    console.error("Alert email failed: missing Resend API key");
    return { sent: false, error: "missing_email_configuration" };
  }
  if (isTestEmail(to)) {
    to = TEST_SINK;
    if (!subject.startsWith("[בדיקה]")) subject = `[בדיקה] ${subject}`;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        from,
        reply_to: MAIL_REPLY_TO,
        to: [to],
        subject,
        html,
        ...(text ? { text } : {}),
        ...(headers ? { headers } : {})
      })
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("Alert email failed", response.status, detail);
      return { sent: false, error: `resend_${response.status}` };
    }
    return { sent: true };
  } catch (error) {
    console.error("Alert email failed", error instanceof Error ? error.message : String(error));
    return { sent: false, error: "email_request_failed" };
  }
}

async function countAttempts(kind: string, column: "ip" | "email", value: string, windowMs: number) {
  if (!value) return 0;
  const since = new Date(Date.now() - windowMs).toISOString();
  let query = supabase.from(ATTEMPTS).select("id", { count: "exact", head: true }).eq("kind", kind).gte("created_at", since);
  query = column === "email" ? query.ilike("email", value) : query.eq("ip", value);
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
}

async function recordAttempt(kind: string, email: string, ip: string, subscriberId?: string) {
  const { error } = await supabase.from(ATTEMPTS).insert({
    kind,
    email: email || null,
    ip: ip || null,
    ...(subscriberId ? { subscriber_id: subscriberId } : {})
  });
  if (error) console.error("Alert attempt log failed", error.message);
}

async function countSubscriberUpdates(subscriberId: string, windowMs: number) {
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await supabase.from(ATTEMPTS).select("id", { count: "exact", head: true })
    .eq("kind", "update").eq("subscriber_id", subscriberId).gte("created_at", since);
  if (error) throw error;
  return count || 0;
}

async function findByEmail(email: string) {
  const { data, error } = await supabase.from(TABLE).select(LOOKUP).ilike("email", email).limit(1);
  if (error) throw error;
  return data?.[0] || null;
}

async function findByPhone9(phone9: string) {
  const { data, error } = await supabase.from(TABLE).select(LOOKUP).eq("phone9", phone9).limit(1);
  if (error) throw error;
  return data?.[0] || null;
}

function writePayload(row: Record<string, unknown>, previous: Record<string, unknown> | null, now: string, consentIp: string, consentUserAgent: string) {
  const payload = consentWritePayload(row, previous, now);
  if (payload.identity_kept) return payload;
  if (payload.consent_at) {
    payload.consent_ip = consentIp || null;
    payload.consent_user_agent = consentUserAgent || null;
  }
  return payload;
}

async function recordIdentityAudit(subscriberId: string, audit: { previous: unknown; incoming: unknown }) {
  const { error } = await supabase.from("business_alert_identity_audit").insert({
    subscriber_id: subscriberId,
    previous: audit.previous,
    incoming: audit.incoming
  });
  if (error) console.error("identity audit was not stored", error.message);
  else console.log("business-alert signup kept the existing name and email", subscriberId);
}

async function writeSubscriber(row: Record<string, unknown>, consentIp: string, consentUserAgent: string, newOnly = false) {
  const now = new Date().toISOString();
  const emailRow = await findByEmail(String(row.email));
  const phoneRow = row.phone9 ? await findByPhone9(String(row.phone9)) : null;
  const plan = planSubscriberWrite({ emailRow, phoneRow });
  const target = [emailRow, phoneRow].find(item => item?.id && item.id === plan.targetId) || null;
  if (newOnly && target?.id) return { id: target.id, unsubscribe_token: target.unsubscribe_token, signupKind: "already_registered", identityKept: true };
  const payload = writePayload(row, target, now, consentIp, consentUserAgent);
  if (payload.identity_kept && plan.targetId) {
    await recordIdentityAudit(String(plan.targetId), payload.identity_audit);
    return {
      id: plan.targetId,
      unsubscribe_token: target?.unsubscribe_token,
      signupKind: "identity_kept",
      previousStatus: target?.status || null,
      consentAt: target?.consent_at || null,
      identityKept: true,
      identityAudit: payload.identity_audit
    };
  }
  if (plan.detachPhoneId) {
    const { error } = await supabase.from(TABLE).update({ phone: null, phone9: null }).eq("id", plan.detachPhoneId);
    if (error) throw error;
  }
  if (plan.action === "update" && plan.targetId) {
    const { data, error } = await supabase.from(TABLE).update(payload).eq("id", plan.targetId).select("id, unsubscribe_token").single();
    if (error) throw error;
    return { ...data, signupKind: "returning", previousStatus: target?.status || null, consentAt: payload.consent_at || target?.consent_at || null };
  }
  const { data, error } = await supabase.from(TABLE).insert(payload).select("id, unsubscribe_token").single();
  if (error?.code === "23505") {
    const again = (await findByEmail(String(row.email))) || (row.phone9 ? await findByPhone9(String(row.phone9)) : null);
    if (!again?.id) throw error;
    if (newOnly) return { id: again.id, unsubscribe_token: again.unsubscribe_token, signupKind: "already_registered", identityKept: true };
    const retry = writePayload(row, again, now, consentIp, consentUserAgent);
    if (retry.identity_kept) {
      await recordIdentityAudit(String(again.id), retry.identity_audit);
      return {
        id: again.id,
        unsubscribe_token: again.unsubscribe_token,
        signupKind: "identity_kept",
        previousStatus: again.status || null,
        consentAt: null,
        identityKept: true,
        identityAudit: retry.identity_audit
      };
    }
    const { data: updated, error: updateError } = await supabase.from(TABLE).update(retry).eq("id", again.id).select("id, unsubscribe_token").single();
    if (updateError) throw updateError;
    return { ...updated, signupKind: "returning", previousStatus: again.status || null, consentAt: retry.consent_at || null };
  }
  if (error || !data?.id) throw error ?? new Error("subscriber_not_created");
  return { ...data, signupKind: "new", previousStatus: null, consentAt: now };
}

// UPDATE_TOKEN_SECRET wins when set. Otherwise the key is derived from the service
// role key (always present in the edge runtime). Neither value is ever logged.
let derivedUpdateTokenKey = "";
function updateTokenSecret() {
  const explicit = Deno.env.get("UPDATE_TOKEN_SECRET") || "";
  if (explicit) return explicit;
  if (!derivedUpdateTokenKey && serviceRoleKey) {
    derivedUpdateTokenKey = createHmac("sha256", serviceRoleKey).update("bsd-update-token-v1").digest("base64url");
  }
  return derivedUpdateTokenKey;
}

async function applyProfileUpdate(body: Record<string, unknown>, origin: string | null, ip: string) {
  const secret = updateTokenSecret();
  if (!secret) return json({ ok: false, error: "token_unavailable" }, 500, origin);
  const ipAttempts = await countAttempts("update", "ip", ip, RATE_LIMITS.updatePerIp.windowMs);
  if (ipAttempts >= RATE_LIMITS.updatePerIp.limit) return json({ ok: false, error: "rate_limited" }, 429, origin);
  const verified = verifyUpdateToken(body.update_token, secret, Date.now());
  if (!verified.ok) return json({ ok: false, error: verified.error }, 400, origin);
  const subAttempts = await countSubscriberUpdates(verified.subscriberId, RATE_LIMITS.updatePerSubscriber.windowMs);
  if (subAttempts >= RATE_LIMITS.updatePerSubscriber.limit) return json({ ok: false, error: "rate_limited" }, 429, origin);
  await recordAttempt("update", "", ip, verified.subscriberId);

  const { data: nonceRow, error: nonceError } = await supabase.from("business_alert_update_nonces")
    .select("nonce, subscriber_id, email_matched, expires_at, used_at")
    .eq("nonce", verified.nonce)
    .maybeSingle();
  if (nonceError) throw nonceError;
  if (!nonceRow || nonceRow.used_at || nonceRow.subscriber_id !== verified.subscriberId || new Date(nonceRow.expires_at).getTime() <= Date.now()) {
    return json({ ok: false, error: "invalid_token" }, 400, origin);
  }

  const { data: stored, error: storedError } = await supabase.from(TABLE).select(LOOKUP).eq("id", verified.subscriberId).maybeSingle();
  if (storedError) throw storedError;
  if (!stored) return json({ ok: false, error: "invalid_token" }, 400, origin);

  let incoming: Record<string, unknown> = { all_good: body.all_good === true };
  if (incoming.all_good !== true) {
    const signup = validateSignup(body);
    if (!signup.ok) return json({ ok: false, error: signup.error, message: errorMessage(signup.error) }, 400, origin);
    incoming = signup.row;
  }
  const now = new Date().toISOString();
  const plan = planSubscriberUpdate({
    stored,
    incoming,
    emailMatched: verified.emailMatched === true && nonceRow.email_matched === true,
    now
  });
  const { data: claimed, error: claimError } = await supabase.from("business_alert_update_nonces")
    .update({ used_at: now })
    .eq("nonce", verified.nonce)
    .is("used_at", null)
    .select("nonce");
  if (claimError) throw claimError;
  if (!claimed?.length) return json({ ok: false, error: "invalid_token" }, 400, origin);

  if (Object.keys(plan.changes).length) {
    const { error } = await supabase.from(TABLE).update(plan.changes).eq("id", stored.id);
    if (error) {
      await supabase.from("business_alert_update_nonces").update({ used_at: null }).eq("nonce", verified.nonce);
      throw error;
    }
  }
  if (plan.lead?.id) {
    const leadPatch: Record<string, unknown> = {};
    if (plan.lead.requested_area !== undefined) leadPatch.requested_area = plan.lead.requested_area;
    if (Object.hasOwn(plan.lead, "budget")) leadPatch.budget = plan.lead.budget;
    if (plan.lead.append_notes) {
      const { data: leadRow } = await supabase.from("leads").select("notes").eq("id", plan.lead.id).maybeSingle();
      leadPatch.notes = appendLeadNotes(leadRow?.notes, plan.lead.append_notes);
    }
    if (Object.keys(leadPatch).length) {
      const { error } = await supabase.from("leads").update(leadPatch).eq("id", plan.lead.id);
      if (error) console.error("lead update was not stored", error.message);
    }
  }
  const closed = ["unsubscribed", "unsubscribed_all", "unsubscribed_email", "unsubscribed_whatsapp"].includes(stored.status);
  const { error: historyError } = await supabase.from("business_alert_subscriber_history").insert({
    subscriber_id: stored.id,
    action: plan.changes.status === "active" && closed ? "reactivate" : plan.action,
    actor: "self_update",
    previous: plan.history.previous,
    next: plan.history.next
  });
  if (historyError) console.error("subscriber history was not stored", historyError.message);
  return json({ ok: true, status: "updated" }, 200, origin);
}

async function unsubscribe(token: string, origin: string | null, ip: string) {
  const attempts = await countAttempts("unsubscribe", "ip", ip, RATE_LIMITS.unsubscribePerIp.windowMs);
  if (attempts >= RATE_LIMITS.unsubscribePerIp.limit) return json({ ok: false, error: "rate_limited" }, 429, origin);
  await recordAttempt("unsubscribe", "", ip);
  const { data, error } = await supabase.rpc("business_alert_unsubscribe_by_token", {
    p_token: token,
    p_channel: "all"
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.found) return json({ ok: false, error: "not_found" }, 404, origin);
  if (row.already) return json({ ok: true, already: true }, 200, origin);
  return json({ ok: true }, 200, origin);
}

// Baruch, 13.11 12:43: one thank-you per subscriber, ever. The flag is claimed before
// the email is sent, so a double submit or a race cannot send a second one.
async function claimWelcome(subscriberId: string) {
  const { data, error } = await supabase.from(TABLE)
    .update({ welcome_sent_at: new Date().toISOString() })
    .eq("id", subscriberId)
    .is("welcome_sent_at", null)
    .select("id");
  if (error) throw error;
  return (data || []).length === 1;
}

// One welcome-back email per return after an unsubscribe.
function lastUnsubscribedAt(row: Record<string, unknown>) {
  const times = [row.unsubscribed_at, row.email_unsubscribed_at, row.whatsapp_unsubscribed_at]
    .map(value => (value ? Date.parse(String(value)) : NaN))
    .filter(value => Number.isFinite(value));
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

async function claimWelcomeBack(existing: Record<string, unknown>) {
  const cutoff = lastUnsubscribedAt(existing);
  let query = supabase.from(TABLE)
    .update({ welcome_back_sent_at: new Date().toISOString() })
    .eq("id", existing.id);
  query = cutoff
    ? query.or(`welcome_back_sent_at.is.null,welcome_back_sent_at.lt.${cutoff}`)
    : query.is("welcome_back_sent_at", null);
  const { data, error } = await query.select("id");
  if (error) throw error;
  return (data || []).length === 1;
}

async function removalButton(subscriberId: string, token: string) {
  const live = await shortLinksLive(supabase);
  return await buttonLink(supabase, {
    live, kind: "unsubscribe", subscriberId, channel: "all", fallback: unsubscribeUrl(token, "all")
  });
}

async function resubscribe(
  existing: Record<string, unknown>,
  row: Record<string, unknown>,
  plan: { status: string; changes: Record<string, unknown>; history: { action: string; previous: unknown; next: unknown } },
  ip: string,
  userAgent: string,
  origin: string | null
) {
  const changes = { ...plan.changes, consent_ip: ip || null, consent_user_agent: userAgent || null };
  const { data: saved, error } = await supabase.from(TABLE).update(changes).eq("id", existing.id)
    .select("id, unsubscribe_token, first_name, last_name, phone, email, address_form, categories, subcategories, regions, region, interests, looking_for, budget_min, budget_max, budget_open, notes, consent_at")
    .single();
  if (error) throw error;
  const { error: historyError } = await supabase.from("business_alert_subscriber_history").insert({
    subscriber_id: existing.id,
    action: plan.history.action,
    actor: "self_signup",
    previous: plan.history.previous,
    next: plan.history.next
  });
  if (historyError) console.error("reactivation history was not stored", historyError.message);
  // A repeated or parallel resubscribe after the same unsubscribe sends nothing more.
  if (!(await claimWelcomeBack(existing))) {
    return json({ ok: true, status: plan.status, emailSent: false, duplicate: true }, 200, origin);
  }
  let thankYou = { sent: false, error: null as string | null };
  if (changes.consent_email === true && saved?.email) {
    const button = await removalButton(String(saved.id), String(saved.unsubscribe_token));
    const oneClick = unsubscribeHttpsUrl(supabaseUrl, saved.unsubscribe_token, "all");
    thankYou = await sendEmail(
      String(saved.email),
      welcomeBackSubject(),
      welcomeBackHtml({ firstName: saved.first_name, unsubscribeLink: button, addressForm: saved.address_form }),
      welcomeBackText({ firstName: saved.first_name, addressForm: saved.address_form }),
      listUnsubscribeHeaders(oneClick)
    );
  }
  const test = isTestSignup(saved || row);
  if (test) await markTestSubscriber(String(existing.id));
  await linkSubscriberToCrm(String(existing.id), { ...row, ...(saved || {}) }, test);
  const alert = internalAlertEmail({ ...saved, notes: saved?.notes ?? row.notes ?? null, signupKind: "resubscribe" });
  const internal = await sendEmail(test ? TEST_SINK : INTERNAL_TO, `${test ? "[בדיקה] " : ""}${alert.subject}`, alert.html, alert.text, undefined, alert.from);
  if (!internal.sent) console.error("Internal alert email was not sent", internal.error || "");
  return json({ ok: true, status: plan.status, emailSent: thankYou.sent }, 200, origin);
}

Deno.serve(async req => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (origin && !allowedOrigins.has(origin)) return json({ ok: false, error: "origin_not_allowed" }, 403, origin);
  if (Number(req.headers.get("content-length") || 0) > 20000) return json({ ok: false, error: "payload_too_large" }, 413, origin);

  try {
    const raw = await req.text();
    if (raw.length > 20000) return json({ ok: false, error: "payload_too_large" }, 413, origin);
    const body = JSON.parse(raw);
    const ip = clientIp(req);
    if (body?.action === "unsubscribe") {
      const token = cleanText(body.token, 200);
      if (!isUnsubscribeToken(token)) return json({ ok: false, error: "invalid_token" }, 400, origin);
      return await unsubscribe(token, origin, ip);
    }

    if (cleanText(body?.website, 200)) return json({ ok: true }, 200, origin);
    if (body?.mode === "update") return await applyProfileUpdate(body, origin, ip);

    const signup = validateSignup(body);
    const emailForLimit = cleanText(body?.email, 180).toLowerCase();
    const ipAttempts = await countAttempts("signup", "ip", ip, RATE_LIMITS.signupPerIp.windowMs);
    const emailAttempts = emailForLimit.includes("@")
      ? await countAttempts("signup", "email", emailForLimit, RATE_LIMITS.signupPerEmail.windowMs)
      : 0;
    if (ipAttempts >= RATE_LIMITS.signupPerIp.limit || emailAttempts >= RATE_LIMITS.signupPerEmail.limit) {
      return json({ ok: false, error: "rate_limited" }, 429, origin);
    }
    await recordAttempt("signup", emailForLimit, ip);
    if (!signup.ok) return json({ ok: false, error: signup.error, message: errorMessage(signup.error) }, 400, origin);

    const inviteSecret = cleanText(body?.invite_token, 200);
    let invite: Record<string, unknown> | null = null;
    if (inviteSecret) {
      const lookup = supabase.from("business_alert_invites")
        .select("id, lead_id, buyer_id, status, expires_at, opened_at, created_by");
      const found = isShortCode(inviteSecret) && inviteSecret.length === 7
        ? await lookup.eq("short_code", inviteSecret).maybeSingle()
        : await lookup.eq("token_hash", hashInviteToken(inviteSecret)).maybeSingle();
      if (found.error) throw found.error;
      const open = inviteOpen(found.data, Date.now());
      if (!open.ok) return json({ ok: false, error: open.error, message: errorMessage(open.error) }, 400, origin);
      invite = found.data;
      if (invite?.created_by) {
        const { data: sender } = await supabase.from('profiles').select('id,full_name,role,status').eq('id',invite.created_by).maybeSingle();
        if (sender?.role === 'agent_authorized' && sender.status === 'active') {
          invite.agent_name = sender.full_name; invite.agent_id = sender.id;
        }
      }
    }

    const secret = updateTokenSecret();
    const phoneRow = signup.row.phone9 ? await findByPhone9(String(signup.row.phone9)) : null;
    const emailRow = await findByEmail(String(signup.row.email));
    const existing = (emailRow?.archived_at ? emailRow : null) || phoneRow || emailRow;
    if (existing?.id && invite) {
      // An invitation proves who referred someone, not permission to overwrite
      // an existing subscriber's profile, ownership or consent preferences.
      const { error } = await supabase.rpc("business_alert_complete_invite", { p_invite_id: invite.id, p_subscriber_id: existing.id });
      if (error) throw error;
      return json({ ok: true, status: "already_registered", duplicate: true }, 200, origin);
    }
    if (existing?.id && !invite) {
      const now = new Date().toISOString();
      const fromArchive = archiveSignupPlan(existing, signup.row, now);
      if (fromArchive) return await resubscribe(existing, signup.row, fromArchive, ip, cleanText(req.headers.get("user-agent"), 300), origin);
      const reactivate = reactivationPlan(existing, signup.row, now);
      if (reactivate) return await resubscribe(existing, signup.row, reactivate, ip, cleanText(req.headers.get("user-agent"), 300), origin);
      if (!secret) return json({ ok: false, error: "token_unavailable" }, 500, origin);
      const nonce = newUpdateNonce();
      const plan = alreadyRegisteredPlan(existing, signup.row.email, { nonce, nowMs: Date.now(), secret });
      const { error } = await supabase.from("business_alert_update_nonces").insert({
        nonce,
        subscriber_id: existing.id,
        email_matched: plan.emailMatched,
        expires_at: plan.expiresAt
      });
      if (error) throw error;
      return json({
        ok: true,
        status: plan.status,
        update_token: plan.update_token,
        ...(plan.prefill ? { prefill: plan.prefill } : {})
      }, 200, origin);
    }

    const invitedRow = { ...signup.row };
    if (invite && !existing?.id) invitedRow.source = invite.agent_id ? "invited_by_agent" : "invited_by_baruch";
    const saved = await writeSubscriber(invitedRow, ip, cleanText(req.headers.get("user-agent"), 300), Boolean(invite));
    if (invite?.id) {
      const { error: attributionError } = await supabase.rpc("business_alert_complete_invite", {
        p_invite_id: invite.id, p_subscriber_id: saved.id, p_claim_new: saved.signupKind === "new"
      });
      if (attributionError) throw attributionError;
      if (saved.signupKind !== "new") return json({ ok: true, status: "already_registered", duplicate: true }, 200, origin);
    }
    const test = isTestSignup(signup.row, body);
    if (test) await markTestSubscriber(String(saved.id));
    await linkSubscriberToCrm(String(saved.id), signup.row, test);
    const {data: exposureSub}=await supabase.from(TABLE).select('crm_lead_id').eq('id',saved.id).maybeSingle();
    if(exposureSub?.crm_lead_id){const {error}=await supabase.rpc('bsd_capture_exposure',{p_lead_id:exposureSub.crm_lead_id,p:exposurePayload(body)});if(error)throw error;}
    if(test)return json({ok:true,emailSent:false,test:true},200,origin);
    // One thank-you and one alert to Baruch per subscriber, ever (double submit, race).
    if (!(await claimWelcome(String(saved.id)))) {
      return json({ ok: true, emailSent: false, emailError: null, duplicate: true }, 200, origin);
    }
    const pageLink = saved.identityKept ? "" : await removalButton(String(saved.id), String(saved.unsubscribe_token));
    const oneClick = unsubscribeHttpsUrl(supabaseUrl, saved.unsubscribe_token, "all");
    const thankYou = await sendEmail(
      signup.row.email,
      thankYouSubject(signup.row.address_form),
      thankYouEmailHtml({ firstName: signup.row.first_name, unsubscribeLink: pageLink, addressForm: signup.row.address_form }),
      thankYouEmailText({ firstName: signup.row.first_name, unsubscribeLink: pageLink, addressForm: signup.row.address_form }),
      listUnsubscribeHeaders(oneClick)
    );
    const alert = internalAlertEmail({
      ...signup.row,
      signupKind: saved.signupKind,
      previousStatus: saved.previousStatus,
      consent_at: saved.consentAt,
      identityKept: saved.identityKept === true,
      invited_by_baruch: Boolean(invite) && !invite?.agent_id,
      invited_by_agent: invite?.agent_name || null
    });
    const internal = await sendEmail(test ? TEST_SINK : INTERNAL_TO, `${test ? "[בדיקה] " : ""}${alert.subject}`, alert.html, alert.text, undefined, alert.from);
    if (!internal.sent) console.error("Internal alert email was not sent", internal.error || "");
    if (!thankYou.sent) {
      // Not delivered: release the claim so a later signup can still send the one thank-you.
      await supabase.from(TABLE).update({ welcome_sent_at: null }).eq("id", saved.id);
    }

    return json({ ok: true, emailSent: thankYou.sent, emailError: thankYou.error ?? null }, 200, origin);
  } catch (error) {
    console.error("business-alert-signup failed", error instanceof Error ? error.message : String(error));
    return json({ ok: false, error: "save_failed" }, 500, origin);
  }
});
