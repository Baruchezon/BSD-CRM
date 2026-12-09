// Server allowlist. No guessed sources and no client-supplied campaign verification.
const SOURCES = ["facebook", "instagram", "google", "chatgpt", "gemini", "claude", "perplexity", "grok", "tiktok", "youtube", "linkedin", "whatsapp", "friend", "business_owner", "broker", "returning", "previous_activity", "other", "dont_remember"];
const clean = (v: unknown, n=200) => typeof v==='string' ? v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n) : '';
export function exposurePayload(body: Record<string, unknown>) {
 const source=clean(body.awareness_source,40);
 const a=body.attribution && typeof body.attribution==='object' && !Array.isArray(body.attribution) ? body.attribution as Record<string,unknown> : {};
 const out: Record<string,unknown>={consent_state:a.consent_state==='granted'?'granted':'essential',marketing_consent:a.marketing_consent===true};
 if(typeof a.landing_page==='string')try{const url=new URL(a.landing_page);if(['https:','http:'].includes(url.protocol)&&['bsd-bbi.co.il','www.bsd-bbi.co.il','lively-wood-e2c6.baruch-ezon.workers.dev'].includes(url.hostname))out.landing_page=(url.origin+url.pathname).slice(0,700);}catch{}
 if(a.consent_state==='granted'){
  for(const k of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','campaign_id','ad_id']){const v=clean(a[k]);if(v)out[k]=v;}
  const host=clean(a.referrer_host,253);if(/^[a-z0-9.-]+$/i.test(host))out.referrer_host=host;
  if(a.marketing_consent===true)for(const k of ['fbclid','gclid','msclkid','ttclid','li_fat_id']){const v=clean(a[k]);if(v)out[k]=v;}
 }
 return {awareness_source:SOURCES.includes(source)?source:null,awareness_other:source==='other'?clean(body.awareness_other)||null:null,attribution:out};
}
