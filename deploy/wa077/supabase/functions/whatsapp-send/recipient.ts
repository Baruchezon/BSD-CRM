import {toE164, type WaRecord, type Conversation} from '../_shared/whatsapp.ts';

// A correction belongs to this manual request only. Never persist it as a card number,
// inherit a different phone's conversation window or accept an implicit redirect.
export const cardNumbers = (r: WaRecord) => r.phones.map(toE164).filter((p): p is string => !!p);
export const belongsElsewhere = (c: Conversation | null, r: WaRecord) =>
  !!c?.record_id && (c.record_table !== r.table || c.record_id !== r.id);

export async function resolveRecipient(r: WaRecord, body: any, manager: boolean, deps: any, preview: boolean) {
  const saved = cardNumbers(r);
  const stored = saved[0] || null;
  const to = Object.hasOwn(body, 'phone') ? toE164(body.phone) : stored;
  if (!to) return {error:'bad_phone'};
  if (Object.hasOwn(body,'confirmed_phone') && body.confirmed_phone!=='+'+to) return {error:'confirm_phone'};
  if (Object.hasOwn(body,'checked_card_phone') && body.checked_card_phone !== stored) return {error:'phone_changed'};
  const corrected = !saved.includes(to);
  if (!corrected) {
    if (deps.db?.rpc && r.language!=='en' && body.checked_card_phone!==undefined) {
      try {
        const lang=await deps.db.rpc('bsd_english_contact',{p_phone:to});
        if(lang.error||typeof lang.data!=='boolean')return {error:'language_unavailable'};
        if(lang.data)return {to,corrected,stored,record:{...r,language:'en'}};
      } catch { return {error:'language_unavailable'}; }
    }
    return {to, corrected, stored, record:r};
  }
  if (!manager || (preview && body.check_phone !== true)) return {error:'phone_not_on_record'};
  if (!preview && (body.confirmed_service !== true || body.confirmed_phone !== '+'+to ||
      body.checked_card_phone !== stored)) return {error:'confirm_phone'};
  if (r.is_archived) return {error:'archived'};
  if (r.opt_out_at && (!r.opt_in_at || Date.parse(r.opt_out_at)>=Date.parse(r.opt_in_at))) return {error:'opted_out'};
  if (deps.cfg.mode==='dry_run' && !deps.cfg.testNumbers.includes(to)) return {error:'dry_run_number_not_allowed'};
  if (to===deps.cfg.twilio.from) return {error:'self_phone'};
  try {
    const [match, conv, blocked, lang] = await Promise.all([
      deps.db.rpc('wa_match_phone',{p_e164:to}),
      deps.store.conversationOrNull(to),
      deps.db.rpc('wa_phone_suppressed',{p_phones:[...saved,to]}),
      deps.db.rpc('bsd_english_contact',{p_phone:to}),
    ]);
    if (match.error || !Array.isArray(match.data) || blocked.error || typeof blocked.data!=='boolean'
        || lang.error || typeof lang.data!=='boolean') return {error:'phone_check_failed'};
    if (blocked.data) return {error:'opted_out'};
    if (belongsElsewhere(conv,r) || match.data.some((m:any)=>m.kind!==r.table || m.id!==r.id)) return {error:'phone_in_use'};
    // Only this scoped object can authorize delivery to the reviewed number. Automatic
    // sends and direct calls to deliver() keep the original card membership check.
    const record = {...r, language:lang.data ? 'en' : r.language, manualDestination:to,
      marketing_opt_in:r.marketing_opt_in && body.confirmed_marketing===true};
    return {to, corrected, stored, record, conv};
  } catch { return {error:'phone_check_failed'}; }
}
