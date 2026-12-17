import {englishStored} from './english-pdf.ts';
import {signature,signatureHtml,englishText,englishName} from './language.ts';
import { createClient } from "npm:@supabase/supabase-js@2";

function cleanEnv(v) {
  // Strip anything outside printable ASCII — guards against stray
  // non-Latin1 characters ending up in a secret value (e.g. from a
  // multi-secret paste), which breaks fetch()'s header construction
  // with "not a valid ByteString".
  return (v || "").replace(/[^\x20-\x7E]/g, "").trim();
}

const SUPABASE_URL = cleanEnv(Deno.env.get("SUPABASE_URL"));
const SERVICE_ROLE_KEY = cleanEnv(Deno.env.get("SB_SERVICE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
const RESEND_API_KEY = cleanEnv(Deno.env.get("RESEND_API_KEY"));
// 09.10.2026 (Baruch): all BSD system emails from «צוות BSD <info@bsd-bbi.co.il>», replies to info@.
// The shared RESEND_FROM_EMAIL secret is no longer read.
const FROM_EMAIL = "צוות BSD <info@bsd-bbi.co.il>";
const REPLY_TO = "info@bsd-bbi.co.il";

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
const BUCKET = "business-files";
const SIGNED_URL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS }
  });
}


function esc(s) {
  return (s ?? "").toString().replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }
  try {
    const { lead_id, business_ids, send_email } = await req.json();
    if (!lead_id || !Array.isArray(business_ids) || !business_ids.length) {
      return jsonResponse({ error: "lead_id and business_ids are required" }, 400);
    }

    // Server-side enforcement: verify the caller is allowed to send
    // presentations at all, and (separately) that email delivery is
    // admin-only — never trust the client's own permission check alone.
    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace("Bearer ", "");
    const { data: userData, error: userErr } = await supabase.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return jsonResponse({ error: "could not verify caller identity" }, 401);
    }
    const { data: callerProfile } = await supabase.from("profiles").select("role,can_send_presentations").eq("id", userData.user.id).single();
    const isManagerOrAdmin = callerProfile && (callerProfile.role === "admin" || callerProfile.role === "manager");
    if (!callerProfile || !(isManagerOrAdmin || callerProfile.can_send_presentations)) {
      return jsonResponse({ error: "you do not have permission to send presentations" }, 403);
    }
    if (send_email && !(callerProfile.role === "admin")) {
      return jsonResponse({ error: "email delivery is admin-only" }, 403);
    }

    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("id,owner_language,full_name,first_name,last_name,email,agreement_status")
      .eq("id", lead_id)
      .single();
    if (leadErr || !lead) {
      return jsonResponse({ error: "buyer not found" }, 404);
    }
    if (!lead.agreement_status || lead.agreement_status === "אין הסכם") {
      return jsonResponse({ error: "buyer has no engagement agreement sent/signed - blocked" }, 403);
    }

    const { data: businesses, error: bizErr } = await supabase
      .from("businesses")
      .select("id,anon_presentation_path")
      .in("id", business_ids);
    if (bizErr) {
      return jsonResponse({ error: bizErr.message }, 500);
    }

    const withFiles = (businesses || []).filter(b => b.anon_presentation_path);
    if (!withFiles.length) {
      return jsonResponse({ error: "none of the selected businesses have a presentation file" }, 400);
    }

    const english=lead.owner_language==='en';
    if(english)for(const b of withFiles){
      if(!await englishStored(supabase,b.anon_presentation_path))return jsonResponse({error:'נדרשות מצגות עם טקסט באנגלית בלבד'},409);
    }
    const links = [];
    for (const b of withFiles) {
      const { data: signed, error: signErr } = await supabase
        .storage.from(BUCKET)
        .createSignedUrl(b.anon_presentation_path, SIGNED_URL_SECONDS,english?{download:'BSD Presentation '+(links.length+1)+'.pdf'}:{});
      if (!signErr && signed) links.push(signed.signedUrl);
    }

    const buyerName = lead.full_name || [lead.first_name, lead.last_name].filter(Boolean).join(" ") || "";

    const buttonsHtml = links.map((url, i) => `
      <tr><td style="padding:8px 0;">
        <a href="${esc(url)}" style="display:inline-block;background:linear-gradient(135deg,#e8cf8a,#c9a24b);color:#0e1b34;
          font-weight:800;text-decoration:none;padding:12px 22px;border-radius:9px;font-family:Arial,sans-serif;">
          📄 הורדת מצגת ${i + 1}
        </a>
      </td></tr>
    `).join("");

    const html = `
    <div dir="rtl" style="font-family:Arial,sans-serif;background:#fbfaf6;padding:30px;">
      <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.08);">
        <div style="background:linear-gradient(135deg,#0e1b34,#16264a);color:#fff;padding:24px 28px;">
          <div style="font-size:11px;letter-spacing:2px;color:#e8cf8a;font-weight:700;">BSD BUSINESS BROKERS ISRAEL</div>
          <div style="font-size:20px;font-weight:800;margin-top:8px;">מצגות אנונימיות עבורך</div>
        </div>
        <div style="padding:24px 28px;color:#1c2333;font-size:14px;line-height:1.7;">
          <p>שלום ${esc(buyerName)},</p>
          <p>כפי שביקשת, מצורפים קישורים להורדת המצגות האנונימיות עבור ההזדמנויות שסימנת:</p>
          <table role="presentation" style="width:100%;">${buttonsHtml}</table>
          <p style="color:#888;font-size:12px;margin-top:18px;">הקישורים תקפים ל-7 ימים. לשאלות נוספות ניתן לפנות ישירות.</p>
        </div>
        <div dir="rtl" style="background:#f7f5ef;padding:16px 28px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#1f2d3d;text-align:right">
          בברכה,<br><b>צוות BSD</b><br><span style="color:#8a6d1f">BSD Business Brokers Israel · מחברים עסקים להזדמנויות</span><br><span dir="ltr"><a href="mailto:info@bsd-bbi.co.il" style="color:#0f5ea8;text-decoration:none">info@bsd-bbi.co.il</a> | <a href="https://www.bsd-bbi.co.il/" style="color:#0f5ea8;text-decoration:none">www.bsd-bbi.co.il</a></span>
        </div>
      </div>
    </div>`;

    if (send_email) {
      if (!lead.email) {
        return jsonResponse({ error: "buyer has no email on file" }, 400);
      }
      const resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: english?'BSD Business Brokers Israel <info@bsd-bbi.co.il>':FROM_EMAIL,
          reply_to: REPLY_TO,
          to: [lead.email],
          subject: english?"Your requested business presentations | BSD":"מצגות אנונימיות - BSD Business Brokers Israel",
          html:english?`<div dir="ltr" lang="en"><p>Hello ${esc(englishName(buyerName))},</p><p>Here are the anonymous presentations you requested.</p>${links.map((url,i)=>`<p><a href="${esc(url)}">View presentation ${i+1}</a></p>`).join('')}${signatureHtml}</div>`:html
        })
      });

      if (!resendRes.ok) {
        const errText = await resendRes.text();
        return jsonResponse({ error: "resend failed: " + errText }, 502);
      }
    }

    return jsonResponse({ ok: true, sent: links.length, english, links });
  } catch (e) {
    return jsonResponse({ error: e.message || String(e) }, 500);
  }
});
