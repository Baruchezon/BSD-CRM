import { createClient } from "npm:@supabase/supabase-js@2";
import { sendSignedCopy } from "../_shared/whatsapp-signed-copy.ts";
import { agreementCrmUpdate, isSellerAgreement } from "./fields.ts";
import { resolveSellerOpeningFee } from "./opening-fee.mjs";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND_API_KEY = (Deno.env.get("RESEND_API_KEY") || "").trim();
// 09.10.2026 (Baruch): every email from BSD systems goes out as «צוות BSD <info@bsd-bbi.co.il>»
// with replies to info@bsd-bbi.co.il. Fixed in code on purpose: the shared RESEND_FROM_EMAIL
// secret is no longer read (it was unset/onboarding@resend.dev, which Resend only lets send
// to the account owner).
const MAIL_FROM = "צוות BSD <info@bsd-bbi.co.il>";
const MAIL_REPLY_TO = "info@bsd-bbi.co.il";
// 09.10.2026 (Baruch): every BSD email ends with the approved signature, no logo.
const SIGNATURE_TEXT = "צוות BSD\nמשביחים עסקים, מחברים הזדמנויות, מובילים עסקאות\ninfo@bsd-bbi.co.il | www.bsd-bbi.co.il";
const INTERNAL_EMAIL = "baruch.ezon@gmail.com";
const BUCKET = "business-files";
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const ALLOWED_ORIGINS = new Set([
  "https://baruchezon.github.io",
  "https://bsd-crm.vercel.app",
]);

function corsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://baruchezon.github.io",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(req: Request, value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json; charset=utf-8" },
  });
}

function normalizePhone(value: unknown) {
  return String(value || "").replace(/\D/g, "");
}

function validUuid(value: unknown) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function base64ToBytes(value: string) {
  const clean = value.includes(",") ? value.split(",").pop()! : value;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function safeText(value: unknown, max = 500) {
  return String(value || "").trim().slice(0, max);
}

async function sendMail(opts: {
  subject: string;
  bodyText: string;
  filename: string;
  pdfBase64: string;
  replyTo?: string;
  idempotencyKey?: string;
}) {
  if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY is not configured");
  const payload: Record<string, unknown> = {
    from: MAIL_FROM,
    to: [INTERNAL_EMAIL],
    subject: opts.subject,
    text: opts.bodyText,
    attachments: [{ filename: opts.filename, content: opts.pdfBase64 }],
  };
  // Internal notice to Baruch: «reply» goes to the signer when known, otherwise to info@.
  payload.reply_to = opts.replyTo || MAIL_REPLY_TO;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
      ...(opts.idempotencyKey ? {"Idempotency-Key":opts.idempotencyKey} : {}),
    },
    body: JSON.stringify(payload),
  });
  const responseBody = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(String(responseBody?.message || responseBody?.error || `HTTP ${response.status}`));
  }
  return responseBody?.id || null;
}

function validBrokerRegistration(value: unknown): boolean {
  return typeof value === "string" && /^\d{9}$/.test(value.replace(/[\s.-]/g, ""));
}

function invalidBrokerRegistration(req: Request) {
  return json(req, { error: "יש להזין מספר ח״פ, עוסק מורשה או תעודת זהות בן 9 ספרות.", code: "broker_registration_required" }, 400);
}

async function completeBrokerOffer(req: Request, input: {
  recordId: string;
  token: string;
  number: string;
  signerEmail: string;
  pdfBase64: string;
  fileName: string;
  details: Record<string, unknown>;
  completed: boolean;
  priorNumber: string | null;
  emailAlreadySent: boolean;
}) {
  const { recordId, token, number, details } = input;
  const first = safeText(details.first_name, 100);
  const last = safeText(details.last_name, 100);
  const office = safeText(details.entity, 120);
  const city = safeText(details.city, 120);
  const address = safeText(details.address, 140);
  const email = input.signerEmail;
  if (!first || !last || !office || !city || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(req, { error: "יש למלא שם פרטי, שם משפחה, אימייל, שם חברה או עוסק מורשה ועיר.", code: "broker_required_fields" }, 400);
  }
  if (!input.completed && !validBrokerRegistration(details.id_number)) return invalidBrokerRegistration(req);
  if (input.completed && input.priorNumber !== number) {
    return json(req, { error: "ההסכם הזה כבר נחתם ונשמר.", code: "agreement_conflict" }, 409);
  }
  const storagePath = `agreements/brokers/${token}/${recordId}.pdf`;
  const bucket = supabase.storage.from(BUCKET);
  let pdfBytes: Uint8Array | null = null;
  if (!input.completed) {
    if (!input.pdfBase64) return json(req, { error: "Missing PDF data", code: "missing_pdf" }, 400);
    try { pdfBytes = base64ToBytes(input.pdfBase64); }
    catch { return json(req, { error: "Invalid PDF data", code: "invalid_pdf" }, 400); }
    if (pdfBytes.length < 100 || pdfBytes.length > 10 * 1024 * 1024) {
      return json(req, { error: "PDF size is invalid", code: "invalid_pdf_size" }, 400);
    }
    const { error } = await bucket.upload(storagePath, pdfBytes, {
      upsert: false, contentType: "application/pdf", cacheControl: "no-cache",
    });
    if (error) {
      const { data: stored } = await bucket.download(storagePath);
      if (!stored) return json(req, { error: "PDF storage failed", code: "upload_failed" }, 500);
      pdfBytes = new Uint8Array(await stored.arrayBuffer());
    }

    const { data: saved, error: saveError } = await supabase.rpc("record_broker_signed_offer", {
      p_broker_id: recordId, p_token: token, p_number: number, p_path: storagePath, p_size: pdfBytes.length,
      p_first: first, p_last: last, p_email: email, p_office: office, p_city: city, p_address: address,
    });
    if (saveError) return json(req, { error: "שמירת ההסכם בכרטיס נכשלה.", code: "crm_update_failed" }, 500);
    if (!saved) return json(req, { error: "כרטיס ההסכם השתנה. יש לפתוח את הקישור העדכני.", code: "offer_changed" }, 409);
  }

  let emailSent = input.completed && input.emailAlreadySent;
  let warning: string | null = null;
  if (!emailSent) {
    try {
      if (!pdfBytes) {
        const { data: stored, error } = await bucket.download(storagePath);
        if (error || !stored) throw new Error("לא ניתן לקרוא את ההסכם החתום השמור");
        pdfBytes = new Uint8Array(await stored.arrayBuffer());
      }
      await sendMail({
        subject: `הסכם מתווך חתום | ${first} ${last}`,
        bodyText: [
          `שם המתווך: ${first} ${last}`, `חברה או עוסק מורשה: ${office}`, `עיר: ${city}`,
          `אימייל: ${email}`, `מספר הסכם: ${number}`,
          "ההסכם החתום מצורף למייל ונשמר בכרטיס המתווך.", "", SIGNATURE_TEXT,
        ].join("\n"),
        filename: input.fileName,
        pdfBase64: bytesToBase64(pdfBytes),
        replyTo: email,
        idempotencyKey: `broker-agreement/${token}`,
      });
      emailSent = true;
    } catch (error) {
      warning = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
    }
    await supabase.from("brokers").update(emailSent
      ? { agreement_email_sent_at: new Date().toISOString(), agreement_email_last_error: null }
      : { agreement_email_last_error: warning })
      .eq("id", recordId).eq("cooperation_completed_token", token);
  }
  return json(req, { ok: true, saved: true, email_sent: emailSent, warning, record_id: recordId, storage_path: storagePath });
}


// Prepare a payment draft only; the 077 dispatcher must independently verify the
// signed version, provider status and duplicate-payment guard before creating/sending a link.
async function stageSellerOpeningFee(table: string, recordId: string, number: string, details: Record<string, unknown>, now: string) {
  const { data, error } = await supabase.from("whatsapp_short_links")
    .select("code,target_url,kind,record_table,record_id,created_by,created_at,expires_at,revoked_at")
    .eq("record_table", table).eq("record_id", recordId).eq("kind", "agreement")
    .is("revoked_at", null).order("created_at", { ascending: false }).limit(101);
  const draft = error || (data || []).length > 100
    ? { status: "review_required", reason: "link_lookup_failed_or_ambiguous" }
    : resolveSellerOpeningFee({ links: data || [], prefillToken: details.agreement_prefill_token,
        displayedFee: details.opening_fee_displayed, table, recordId, now: Date.parse(now) });
  const { error: insertError } = await supabase.from("signed_opening_fee_drafts").insert({
    record_table: table, record_id: recordId, agreement_number: number,
    ...draft, vat_rate: 18,
  });
  // Retried signature requests must not overwrite an existing fee or reuse the source.
  if (insertError && insertError.code !== "23505") console.error("opening_fee_draft_store_failed", insertError.code);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Invalid JSON", code: "invalid_json" }, 400);
  }

  const tableName = safeText(body.table_name, 30);
  const leadType = safeText(body.lead_type, 30) || null;
  const recordIdInput = safeText(body.record_id, 100);
  const phone = safeText(body.phone, 40);
  const agreementNumber = safeText(body.agreement_number, 80);
  const signerName = safeText(body.signer_name, 200);
  const signerEmail = safeText(body.signer_email, 250);
  const pdfBase64 = safeText(body.pdf_base64, 12_000_000);
  const filename = safeText(body.filename, 240) || `signed-agreement-${agreementNumber}.pdf`;
  const details = (body.details && typeof body.details === "object")
    ? body.details as Record<string, unknown>
    : {};

  if (!["businesses", "leads", "brokers"].includes(tableName)) {
    return json(req, { error: "Invalid agreement table", code: "invalid_table" }, 400);
  }
  if (tableName === "leads" && !["buyer", "partner", "seller"].includes(leadType || "")) {
    return json(req, { error: "Invalid lead type", code: "invalid_lead_type" }, 400);
  }
  if (!phone || !agreementNumber) {
    return json(req, { error: "Missing required agreement data", code: "missing_fields" }, 400);
  }

  // Seller card fields are checked before any storage or CRM write, so a bad
  // company number never lands in id_number and never replaces the listing name.
  const mapped = agreementCrmUpdate({
    tableName: tableName as "businesses" | "leads" | "brokers",
    leadType,
    details,
    signerName,
    signerEmail,
  });
  if ("error" in mapped) {
    const sellerErrors: Record<string, string> = {
      invalid_id_number: "מספר הח.פ / עוסק מורשה חייב להיות 9 ספרות",
      missing_legal_name: "חסר שם משפטי של העסק",
      missing_address: "חסרה כתובת",
    };
    return json(req, { error: sellerErrors[mapped.error] || "פרטי ההסכם לא תקינים", code: mapped.error }, 400);
  }

  let recordId = validUuid(recordIdInput) ? recordIdInput : "";
  if (!recordId) {
    if (tableName === "brokers") {
      const { data } = await supabase
        .from("brokers").select("id")
        .eq("phone", phone).limit(1).maybeSingle();
      recordId = data?.id || "";
    } else {
      const { data } = await supabase.rpc("find_agreement_record", {
        p_table_name: tableName,
        p_phone: phone,
        p_lead_type: leadType,
      });
      recordId = data || "";
    }
  }
  if (!recordId) {
    return json(req, { error: "Agreement record was not found", code: "record_not_found" }, 404);
  }

  const phoneColumn = tableName === "businesses" ? "owner_phone" : "phone";
  const selectColumns = [
    "id", phoneColumn, "agreement_status", "agreement_number",
    "agreement_pdf_path", "agreement_email_sent_at",
  ];
  if (tableName === "brokers") selectColumns.push("cooperation_token", "cooperation_completed_token");
  else selectColumns.push("agreement_resend_at");
  const { data: record, error: recordError } = await supabase
    .from(tableName).select(selectColumns.join(",")).eq("id", recordId).maybeSingle()
    .overrideTypes<{ id: string; agreement_status: string; agreement_number: string | null; agreement_pdf_path: string | null; agreement_email_sent_at: string | null; cooperation_token?: string; cooperation_completed_token?: string } & Record<string, unknown>>();

  if (recordError || !record) {
    return json(req, { error: "Agreement record was not found", code: "record_lookup_failed" }, 404);
  }
  const comparablePhone = (value: unknown) => {
    const digits = normalizePhone(value);
    return tableName === "brokers" && /^972[1-9]/.test(digits) ? "0" + digits.slice(3) : digits;
  };
  if (comparablePhone(record[phoneColumn]) !== comparablePhone(phone)) {
    return json(req, { error: "Agreement link does not match this record", code: "record_mismatch" }, 403);
  }
  const offerToken = safeText(details.cooperation_token, 36);
  if (tableName === "brokers" && (record.cooperation_token || offerToken)) {
    if (!validUuid(offerToken) || record.cooperation_token !== offerToken) {
      return json(req, { error: "יש לפתוח את הקישור העדכני שהתקבל מ־BSD", code: "offer_mismatch" }, 409);
    }
    const { data: offer, error: offerError } = await supabase.rpc("get_broker_cooperation", { p_token: offerToken }).maybeSingle();
    if (offerError || !offer || (offer as { id: string }).id !== recordId) {
      return json(req, { error: "תוקף הקישור פג או שהקישור הוחלף", code: "offer_unavailable" }, 409);
    }
    return completeBrokerOffer(req, {
      recordId, token: offerToken, number: agreementNumber, signerEmail, pdfBase64, fileName: filename, details,
      completed: record.cooperation_completed_token === offerToken, priorNumber: record.agreement_number,
      emailAlreadySent: Boolean(record.agreement_email_sent_at),
    });
  }
  if (tableName === "brokers" && record.agreement_status !== "יש הסכם חתום" && !validBrokerRegistration(details.id_number)) {
    return invalidBrokerRegistration(req);
  }
  if (!["נשלח הסכם לחתימה", "יש הסכם חתום"].includes(record.agreement_status || "")) {
    return json(req, { error: "Agreement is not awaiting signature", code: "invalid_status" }, 409);
  }
  // 13.12.2026 (Baruch): «שלח שוב הסכם» — a new agreement number is accepted only after the CRM
  // asked for a resend (agreement_resend_at). The previous signed PDF is kept as an earlier version.
  const isNewVersion = Boolean(record.agreement_pdf_path && record.agreement_number &&
      record.agreement_number !== agreementNumber);
  if (isNewVersion && !(tableName !== "brokers" && record.agreement_resend_at)) {
    return json(req, { error: "A different signed agreement already exists", code: "agreement_conflict" }, 409);
  }
  const versionPath = (num: string) =>
    `agreements/${tableName}/${recordId}/v-${String(num).replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;
  if (isNewVersion && !pdfBase64) {
    return json(req, { error: "Missing PDF data", code: "missing_pdf" }, 400);
  }
  if (isNewVersion) {
    const oldPath = versionPath(record.agreement_number!);
    const { error: copyError } = await supabase.storage.from(BUCKET).copy(record.agreement_pdf_path!, oldPath);
    if (copyError && !/exist/i.test(copyError.message || "")) {
      return json(req, { error: "Previous agreement could not be archived", detail: copyError.message, code: "archive_failed" }, 500);
    }
    await supabase.from("signed_agreements").update({ storage_path: oldPath })
      .eq("table_name", tableName).eq("record_id", recordId).eq("storage_path", record.agreement_pdf_path!);
  }

  let pdfBytes: Uint8Array;
  let pdfForEmail: string;
  let storagePath = record.agreement_pdf_path || `agreements/${tableName}/${recordId}.pdf`;

  if (pdfBase64) {
    try {
      pdfBytes = base64ToBytes(pdfBase64);
    } catch {
      return json(req, { error: "Invalid PDF data", code: "invalid_pdf" }, 400);
    }
    if (pdfBytes.length < 100 || pdfBytes.length > 10 * 1024 * 1024) {
      return json(req, { error: "PDF size is invalid", code: "invalid_pdf_size" }, 400);
    }
    pdfForEmail = pdfBase64.includes(",") ? pdfBase64.split(",").pop()! : pdfBase64;

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, pdfBytes, {
        upsert: true,
        contentType: "application/pdf",
        cacheControl: "no-cache",
      });
    if (uploadError) {
      return json(req, { error: "PDF storage failed", detail: uploadError.message, code: "upload_failed" }, 500);
    }
  } else {
    if (!record.agreement_pdf_path) {
      return json(req, { error: "Missing PDF data", code: "missing_pdf" }, 400);
    }
    const { data: storedPdf, error: downloadError } = await supabase.storage
      .from(BUCKET).download(record.agreement_pdf_path);
    if (downloadError || !storedPdf) {
      return json(req, { error: "Stored PDF could not be loaded", detail: downloadError?.message, code: "download_failed" }, 500);
    }
    pdfBytes = new Uint8Array(await storedPdf.arrayBuffer());
    pdfForEmail = bytesToBase64(pdfBytes);
  }

  const now = new Date().toISOString();
  const update: Record<string, unknown> = {
    agreement_status: "יש הסכם חתום",
    agreement_number: agreementNumber,
    agreement_pdf_path: storagePath,
    agreement_pdf_uploaded_at: pdfBase64 ? now : undefined,
    agreement_email_last_error: null,
    ...mapped.update,
  };
  if (tableName !== "brokers") update.agreement_resend_at = null;

  if (tableName === "leads") {
    update.agreement_sent = true;
    update.agreement_signed = true;
    update.agreement_signed_date = now.slice(0, 10);
  }
  for (const key of Object.keys(update)) {
    if (update[key] === undefined) delete update[key];
  }

  const updateQuery = supabase.from(tableName).update(update).eq("id", recordId);
  const { data: savedRecord, error: updateError } = await updateQuery.select("id").maybeSingle();
  if (!updateError && !savedRecord) {
    return json(req, { error: "כרטיס ההסכם השתנה. יש לפתוח את הקישור העדכני.", code: "offer_changed" }, 409);
  }
  if (updateError) {
    return json(req, { error: "CRM update failed", detail: updateError.message, code: "crm_update_failed" }, 500);
  }

  // Every signed version is kept in signed_agreements (current one also stays at storagePath).
  if (tableName !== "brokers" && pdfBase64) {
    try {
      const vPath = versionPath(agreementNumber);
      const { error: vErr } = await supabase.storage.from(BUCKET).upload(vPath, pdfBytes, {
        upsert: true, contentType: "application/pdf", cacheControl: "no-cache",
      });
      if (!vErr) {
        const { error: signedVersionError } = await supabase.from("signed_agreements").upsert({
          table_name: tableName, record_id: recordId, lead_type: leadType, agreement_number: agreementNumber,
          storage_path: vPath, file_size: pdfBytes.length, signer_name: signerName || null,
          phone_at_signing: phone, signed_at: now,
        }, { onConflict: "table_name,record_id,agreement_number" });
        if (!signedVersionError && isSellerAgreement(tableName, leadType)) {
          await stageSellerOpeningFee(tableName, recordId, agreementNumber, details, now);
        }
      }
    } catch (_e) { /* versions list is best-effort; the signed agreement itself is already saved */ }
  }

  let emailSent = Boolean(record.agreement_email_sent_at) && !isNewVersion;
  let emailWarning: string | null = null;
  if (!emailSent) {
    const typeLabel = tableName === "businesses"
      ? "מוכר עסק"
      : tableName === "brokers"
      ? "מתווך"
      : leadType === "buyer" ? "קונה פוטנציאלי" : "לקוח";
    const lines = [
      `הסכם חתום חדש: ${typeLabel}`,
      `שם: ${signerName}`,
      `טלפון: ${phone}`,
      signerEmail ? `אימייל: ${signerEmail}` : "",
      `מספר הסכם: ${agreementNumber}`,
      `תאריך חתימה: ${new Date().toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" })}`,
      isSellerAgreement(tableName, leadType) && (update.legal_name || update.company)
        ? `שם משפטי: ${update.legal_name || update.company}` : "",
      isSellerAgreement(tableName, leadType) && update.id_number
        ? `ח.פ / עוסק מורשה: ${update.id_number}${update.entity_type ? " (" + update.entity_type + ")" : ""}` : "",
      isSellerAgreement(tableName, leadType) && update.address ? `כתובת: ${update.address}` : "",
      "",
      "קובץ ה PDF החתום מצורף למייל זה ונשמר גם בכרטיס הלקוח במערכת BSD CRM.",
    ].filter(Boolean);
    lines.push("", SIGNATURE_TEXT);
    try {
      await sendMail({
        subject: `${isNewVersion ? "הסכם חתום מחודש" : "הסכם חתום"} (${typeLabel}) – ${signerName}`,
        bodyText: lines.join("\n"),
        filename,
        pdfBase64: pdfForEmail,
        replyTo: signerEmail || undefined,
      });
      emailSent = true;
      await supabase.from(tableName).update({
        agreement_email_sent_at: new Date().toISOString(),
        agreement_email_last_error: null,
      }).eq("id", recordId);
    } catch (error) {
      emailWarning = error instanceof Error ? error.message : String(error);
      await supabase.from(tableName).update({
        agreement_email_last_error: emailWarning.slice(0, 1000),
      }).eq("id", recordId);
    }
  }

  // 11.10.2026 (WhatsApp Cloud API, pilot): signed copy to the client on WhatsApp. Inert unless WHATSAPP_MODE is
  // set and the record is switched to whatsapp_channel = 'api'. Never affects the signing result.
  let whatsappCopy: unknown = null;
  try {
    whatsappCopy = await Promise.race([
      sendSignedCopy({ db: supabase, table: tableName as "leads" | "businesses" | "brokers", recordId, agreementNumber, storagePath }),
      new Promise((resolve) => setTimeout(() => resolve({ attempted: true, ok: false, error: "timeout" }), 8000)),
    ]);
  } catch (error) {
    whatsappCopy = { attempted: true, ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "error" };
  }

  return json(req, {
    ok: true,
    saved: true,
    whatsapp_copy: whatsappCopy,
    email_sent: emailSent,
    warning: emailWarning,
    record_id: recordId,
    storage_path: storagePath,
  });
});
