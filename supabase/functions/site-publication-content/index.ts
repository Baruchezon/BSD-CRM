// Website-only marketing copy for a public BSD business listing.
// This function never changes the shared anonymous summary used by other channels.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { localSafetyScan } from './lib.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};
const reply = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers });

async function findAvailablePhoto(path: unknown, businessId: string): Promise<string | null> {
  if (typeof path !== 'string' || !path.startsWith('public-listings/' + businessId + '/') ||
      !/^public-listings\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:png|jpe?g|webp)$/i.test(path)) return null;
  try {
    const url = supabase.storage.from('site-content-images').getPublicUrl(path).data.publicUrl;
    const image = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(4500) });
    return image.ok && /^image\/(png|jpeg|webp)\b/i.test(image.headers.get('Content-Type') || '') ? path : null;
  } catch {
    return null;
  }
}

// The website is static. Dispatch an immediate safe rebuild if the secret is configured.
// Never expose this token in the browser. Otherwise next scheduled refresh applies.
async function dispatchWebsiteRefresh(): Promise<string> {
  const token = (Deno.env.get('BSD_WEBSITE_GITHUB_WORKFLOW_TOKEN') || '').trim();
  if (!token) return 'next_scheduled_refresh';
  try {
    const response = await fetch('https://api.github.com/repos/Baruchezon/bsd-bbi-website/actions/workflows/daily-public-listings.yml/dispatches', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main' }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok ? 'workflow_queued' : 'next_scheduled_refresh';
  } catch (_e) {
    return 'next_scheduled_refresh';
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return reply({ error: 'Only POST is supported' }, 405);

  try {
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return reply({ error: 'נדרשת התחברות' }, 401);
    const { data: auth, error: authError } = await supabase.auth.getUser(jwt);
    if (authError || !auth.user) return reply({ error: 'אין התחברות תקינה' }, 401);

    const { data: profile, error: profileError } = await supabase.from('profiles')
      .select('role,status').eq('id', auth.user.id).single();
    if (profileError || !profile || profile.status !== 'active' || !['admin', 'manager'].includes(profile.role)) {
      return reply({ error: 'אין הרשאה לעריכת פרסום באתר' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const businessId = typeof body.business_id === 'string' ? body.business_id.trim() : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(businessId)) {
      return reply({ error: 'מספר עסק לא תקין' }, 400);
    }
    const action = body.action || 'save';
    if (!['save', 'reset', 'publish', 'activate', 'deactivate'].includes(action)) return reply({ error: 'פעולה לא מוכרת' }, 400);

    const { data: business, error: readError } = await supabase.from('businesses').select('*').eq('id', businessId).maybeSingle();
    if (readError || !business) return reply({ error: 'העסק לא נמצא' }, 404);
    let title: string | null = null;
    let marketingText: string | null = null;

    if (action === 'save' || action === 'publish') {
      title = typeof body.title === 'string' ? body.title.trim() : '';
      marketingText = typeof body.marketing_text === 'string' ? body.marketing_text.trim() : '';
      if (!title || !marketingText || title.length > 180 || marketingText.length > 6000) {
        return reply({ error: 'יש למלא כותרת ותיאור שיווקי באורך תקין' }, 400);
      }
      const issues = localSafetyScan(title + '\n' + marketingText, business);
      if (issues.length) {
        return reply({ error: 'זוהו פרטים שעלולים לחשוף את העסק. יש לערוך את המלל.', issues }, 422);
      }
    }

    // 12.12.2026 (ברוך, מרכז הבקרה): הורדה מהאתר בלחיצה. מכבה את הפרסום באתר
    // ומפעיל מיד בנייה מחדש של האתר, כדי שהעסק ירד בלי לחכות לעדכון היומי.
    if (action === 'deactivate') {
      // The control center first turns the flag off under the user's own sign-in (so the
      // history shows who did it), then asks here only for the immediate rebuild.
      if (business.public_listing_active !== true) {
        return reply({ ok: true, published: false, deactivated: true, refresh: await dispatchWebsiteRefresh() });
      }
      let removal = supabase.from('businesses').update({ public_listing_active: false }).eq('id', businessId);
      const removedAt = business.updated_at;
      removal = removedAt === null ? removal.is('updated_at', null) : removal.eq('updated_at', removedAt);
      const { data: removed, error: removeError } = await removal.select('public_listing_active').maybeSingle();
      if (removeError) return reply({ error: 'ההורדה מהאתר נכשלה. אפשר לנסות שוב.' }, 500);
      if (!removed) return reply({ error: 'כרטיס העסק השתנה בזמן ההורדה. יש לנסות שוב.' }, 409);
      const refresh = await dispatchWebsiteRefresh();
      return reply({ ok: true, published: false, deactivated: true, refresh });
    }

    if (action === 'publish' || action === 'activate') {
      if (business.listing_status !== 'active' || business.is_archived || business.crm_stage !== null) {
        return reply({ error: 'לא ניתן לפרסם עסק שאינו פעיל במאגר העסקים' }, 409);
      }
      const anonTitle = String(business.anon_display_name || '').trim();
      const anonText = String(business.anon_summary || '').trim();
      const sharedCopySafe = Boolean(anonTitle && anonText) &&
        !localSafetyScan(anonTitle + '\n' + anonText, business).length;
      if (action === 'publish' && !sharedCopySafe) {
        return reply({ error: 'כדי לפרסם מלל מותאם, יש לשמור שם ותקציר אנונימיים תקינים. אפשר לפרסם מלל כללי דרך שמירת הכרטיס.' }, 422);
      }
      const effectiveTitle = String(business.public_listing_marketing_title || '').trim() || anonTitle;
      const effectiveText = String(business.public_listing_marketing_text || '').trim() || anonText;
      const genericCopy = action === 'activate' && (!sharedCopySafe ||
        localSafetyScan(effectiveTitle + '\n' + effectiveText, business).length > 0);

      const gallery = Array.isArray(business.public_listing_photo_paths) ? business.public_listing_photo_paths : null;
      const legacyPath = business.public_listing_image_draft_path || business.public_listing_image_path;
      const approvedLegacyPath = body.accepted_image_anonymity === true && body.expected_image_path === legacyPath
        ? legacyPath : null;
      const selectedPhoto = gallery ? gallery[0] : approvedLegacyPath;
      const photo = selectedPhoto === business.public_listing_image_path ? selectedPhoto
        : await findAvailablePhoto(selectedPhoto, businessId);
      const photoUnavailable = Boolean(selectedPhoto && !photo);
      const updatePhoto = gallery !== null || Boolean(photo);
      let publication = supabase.from('businesses').update({
        ...(action === 'publish' ? {
          public_listing_marketing_title: title,
          public_listing_marketing_text: marketingText,
        } : {}),
        ...(updatePhoto ? {
          public_listing_image_path: photo || (photoUnavailable ? business.public_listing_image_path : null),
          public_listing_image_draft_path: null,
        } : {}),
        ...(!genericCopy ? { anon_card_active: true } : {}),
        public_listing_use_generic_copy: genericCopy,
        public_listing_active: true,
      }).eq('id', businessId);
      const updatedAt = business.updated_at;
      publication = updatedAt === null ? publication.is('updated_at', null) : publication.eq('updated_at', updatedAt);
      const { data: published, error: publishError } = await publication.select('public_listing_active,public_listing_published_at,anon_card_active').maybeSingle();
      if (publishError) {
        const error = publishError.code === '23514'
          ? 'יש להסיר מהתקציר האנונימי פרטים מזהים לפני הפרסום.'
          : 'שמירת הפרסום נכשלה. אפשר לנסות שוב.';
        return reply({ error }, publishError.code === '23514' ? 422 : 500);
      }
      if (!published) return reply({ error: 'כרטיס העסק השתנה בזמן הפרסום. יש לנסות שוב.' }, 409);

      // The website is static. Dispatch an immediate safe rebuild if the secret is configured.
      // Never expose this token in the browser. Otherwise next scheduled refresh applies.
      const refresh = await dispatchWebsiteRefresh();
      return reply({ ok: true, published: true, refresh, published_at: published.public_listing_published_at,
        anon_card_active: published.anon_card_active, generic_copy: genericCopy, photo_unavailable: photoUnavailable });
    }

    const { data: saved, error: saveError } = await supabase.from('businesses')
      .update({ public_listing_marketing_title: title, public_listing_marketing_text: marketingText })
      .eq('id', businessId)
      .select('public_listing_marketing_title, public_listing_marketing_text')
      .single();
    if (saveError || !saved) return reply({ error: 'לא ניתן לשמור את המלל הציבורי' }, 500);
    return reply({ ok: true, title: saved.public_listing_marketing_title, marketing_text: saved.public_listing_marketing_text });
  } catch (err) {
    return reply({ error: 'שמירת הפרסום נכשלה' }, 500);
  }
});
