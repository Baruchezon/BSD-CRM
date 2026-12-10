-- 10.12.2026 (בקשת ברוך): חיפוש כללי מקצועי בכל המערכת.
-- * כל מילה נבדקת בנפרד, בכל סדר ובכל שדה ("רוזנברג ניתאי", "רונן רעננה", "מנגל בית שמש").
-- * נרמול עברית: רווחים כפולים, אותיות סופיות, ניקוד, גרש/גרשיים, מקפים וסימנים, וו/יי כפולים.
-- * סבילות לשגיאות כתיב (pg_trgm) כשאין מספיק התאמות מדויקות - מסומן fuzzy.
-- * לכל תוצאה: location = סוג הכרטיס + המסך שבו היא מוצגת, לפי אותם כללים של המסכים עצמם.
-- * linked = כרטיסים נוספים של אותו אדם (אותו טלפון / קישור seller_id).
-- * בלי תקרה של 18 לכל סוג; p_limit עד 300 ("הצג עוד").
-- הפונקציות הקודמות נשמרות בשם *_prev_20261210 (ללא הרשאה למשתמשים) לשחזור מיידי.
-- SECURITY INVOKER: התוצאות עדיין לפי הרשאות השורה של המשתמש המחפש.

alter function public.crm_global_search(text, integer) rename to crm_global_search_prev_20261210;
revoke execute on function public.crm_global_search_prev_20261210(text, integer) from authenticated, anon, public;
alter function public.crm_global_search_subscribers(text, integer) rename to crm_global_search_subscribers_prev_20261210;
revoke execute on function public.crm_global_search_subscribers_prev_20261210(text, integer) from authenticated, anon, public;

-- נרמול טקסט לחיפוש (צד החיפוש בלבד - לא משנה נתונים שמורים).
create or replace function public.crm_search_norm(p text)
returns text language sql immutable parallel safe set search_path to 'pg_catalog' as $$
  select replace(
           btrim(regexp_replace(
             replace(replace(
               regexp_replace(
                 regexp_replace(
                   translate(regexp_replace(lower(coalesce(p, '')), '[' || chr(1425) || '-' || chr(1479) || ']', '', 'g'),
                             'ךםןףץ', 'כמנפצ'),
                   '["''`' || chr(1523) || chr(1524) || chr(8216) || chr(8217) || chr(8220) || chr(8221) || ']', '', 'g'),
                 '[^[:alnum:]@]+', ' ', 'g'),
               'וו', 'ו'), 'יי', 'י'),
             '\s+', ' ', 'g')),
           'ראשונ לציונ', 'ראשלצ')
$$;

-- כל מילה בחיפוש חייבת להופיע בטקסט. מילה של 3+ ספרות נמצאת גם בלי רווחים (2610 1088 / 26101088).
create or replace function public.crm_search_tokens_match(p_hay text, p_toks text[])
returns boolean language sql immutable parallel safe set search_path to 'pg_catalog' as $$
  select coalesce(bool_and(strpos(p_hay, t) > 0 or (t ~ '^\d{3,}$' and strpos(replace(p_hay, ' ', ''), t) > 0)), false)
  from unnest(p_toks) t where t <> ''
$$;

-- איפה כרטיס ליד/קונה מוצג בפועל - אותם כללים כמו leads.html (leadVisibleOnBuyersList)
-- ו-leads-hub.html (BSDLeadLifecycle.pending, crm_stage).
create or replace function public.crm_search_lead_place(l public.leads)
returns jsonb language sql stable set search_path to 'pg_catalog', 'public' as $$
  with f as (
    select coalesce(l.is_archived, false) as arch,
           (not coalesce(l.is_archived, false) and l.crm_stage is null
             and not exists (select 1 from public.businesses b where b.seller_id = l.id)
             and (l.website_intake_stage in ('new', 'contacted')
                  or (l.source = 'שיחה טלפונית נכנסת' and coalesce(l.status, '') not in ('הועבר לקונה', 'הועבר למוכר'))
                  or (l.type = 'seller' and l.website_intake_stage is null))) as pending,
           (not coalesce(l.is_archived, false) and l.crm_stage is null and l.type::text in ('buyer', 'partner')
             and not (coalesce(l.website_intake_stage, '') in ('new', 'contacted', 'training')
                      and not (l.agreement_status = 'יש הסכם חתום' or coalesce(l.agreement_signed, false)))) as buyers
  )
  select case
    when arch and l.type::text = 'seller' then jsonb_build_object('place', 'ארכיון (מוכרים לא מוצגים ברשימת הארכיון)', 'page', 'leads.html')
    when arch then jsonb_build_object('place', 'ארכיון קונים ומשקיעים', 'page', 'leads.html')
    when l.crm_stage = 'in_progress' then jsonb_build_object('place', 'מסך הלידים · לקוחות בטיפול', 'page', 'leads.html')
    when l.crm_stage is not null then jsonb_build_object('place', 'מסך הלידים · לידים', 'page', 'leads.html')
    when pending and buyers then jsonb_build_object('place', 'מסך הלידים + רשימת הקונים והמשקיעים', 'page', 'leads.html')
    when pending then jsonb_build_object('place', case when l.source ~* '(אתר|site123|website)' then 'מסך הלידים · ליד מהאתר' else 'מסך הלידים · לידים' end, 'page', 'leads-hub.html')
    when buyers then jsonb_build_object('place', 'רשימת הקונים והמשקיעים', 'page', 'leads.html')
    else jsonb_build_object('place', 'לא מוצג באף רשימה (נפתח מהחיפוש)', 'page', 'leads.html')
  end
  from f
$$;

create or replace function public.crm_search_lead_card(l public.leads)
returns text language sql stable set search_path to 'pg_catalog', 'public' as $$
  select case when (public.crm_search_lead_place(l)->>'place') like 'מסך הלידים%' and l.crm_stage is distinct from 'in_progress' then 'ליד'
              when l.type::text = 'seller' then 'כרטיס בעל עסק'
              when l.type::text = 'partner' or l.buyer_type ilike '%משקיע%' then 'כרטיס משקיע'
              else 'כרטיס קונה' end
$$;

create or replace function public.crm_search_biz_place(b public.businesses)
returns text language sql stable set search_path to 'pg_catalog', 'public' as $$
  select case
    when coalesce(b.is_archived, false) then 'ארכיון העסקים'
    when b.crm_stage = 'in_progress' then 'מסך הלידים · לקוחות בטיפול'
    when b.crm_stage is not null then 'מסך הלידים · לידים'
    when b.listing_status = 'sold' then 'רשימת העסקים · נמכר'
    when b.listing_status = 'removed' then 'רשימת העסקים · עסקה לא פעילה'
    else 'רשימת העסקים' end
$$;

create or replace function public.crm_global_search_subscribers(p_q text, p_limit integer default 15)
returns table(kind text, id uuid, title text, subtitle text, badge text, extra_badge text, is_archived boolean,
              href text, rank integer, updated_at timestamptz)
language plpgsql stable security definer set search_path to 'pg_catalog', 'public' as $$
declare
  q text := btrim(coalesce(p_q, ''));
  qn text; toks text[]; d text;
begin
  if not exists (select 1 from public.profiles where profiles.id = auth.uid() and status = 'active' and role in ('admin', 'manager')) then
    return;
  end if;
  if char_length(q) < 2 then return; end if;
  qn := public.crm_search_norm(q);
  toks := array(select t from unnest(string_to_array(qn, ' ')) t where t <> '');
  d := public.crm_search_digits(q);
  if char_length(d) < 5 or q !~ '^[0-9\s+().‐‑–-]+$' then d := ''; end if;
  return query
  select 'subscriber'::text, s.id,
         coalesce(nullif(btrim(concat_ws(' ', s.first_name, s.last_name)), ''), s.email, 'נרשם ללא שם'),
         concat_ws(' · ', nullif(s.phone, ''), nullif(s.region, ''), case s.status when 'active' then 'פעיל' when 'unsubscribed_all' then 'הוסר מכל הדיוור' when 'unsubscribed_email' then 'הוסר מדיוור מייל' else nullif(s.status, '') end),
         'נרשם לעדכונים'::text,
         case when s.crm_lead_id is not null then 'מקושר לכרטיס' end,
         (s.archived_at is not null),
         'site-buyers.html?open=' || s.id::text,
         (case when d <> '' and d = public.crm_search_digits(s.phone) or lower(s.email) = lower(q) then 100
               when public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', s.first_name, s.last_name)), toks) then 60
               else 30 end) - (case when s.archived_at is not null then 5 else 0 end),
         coalesce(s.updated_at, s.created_at)
  from public.business_alert_subscribers s
  where not coalesce(s.is_test, false)
    and (public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', s.first_name, s.last_name, s.email, s.region)), toks)
         or (d <> '' and public.crm_search_digits(s.phone) like '%' || d || '%'))
  order by 9 desc, 10 desc nulls last
  limit greatest(1, least(coalesce(p_limit, 15), 300));
end $$;
revoke execute on function public.crm_global_search_subscribers(text, integer) from anon, public;
grant execute on function public.crm_global_search_subscribers(text, integer) to authenticated, service_role;

create function public.crm_global_search(p_q text, p_limit integer default 40)
returns table(kind text, id uuid, title text, subtitle text, badge text, extra_badge text, is_archived boolean,
              href text, rank integer, updated_at timestamptz, location text, linked jsonb, fuzzy boolean)
language plpgsql stable security invoker set search_path to 'pg_catalog', 'public' as $$
declare
  q text := btrim(coalesce(p_q, ''));
  qn text;
  toks text[];
  d text;
  lim integer;
  fz boolean;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where profiles.id = auth.uid() and status = 'active') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(q) < 2 then return; end if;
  q := left(regexp_replace(q, '\s+', ' ', 'g'), 120);
  qn := public.crm_search_norm(q);
  toks := array(select t from unnest(string_to_array(qn, ' ')) t where t <> '');
  d := public.crm_search_digits(q);
  -- ספרות כטלפון רק כשהחיפוש הוא בעיקר מספר עם 5+ ספרות (מספר קצר כמו 1109 = מספר לקוח/עסק).
  if char_length(d) < 5 or q !~ '^[0-9\s+().‐‑–-]+$' then d := ''; end if;
  if coalesce(array_length(toks, 1), 0) = 0 and d = '' then return; end if;
  lim := greatest(1, least(coalesce(p_limit, 40), 300));
  -- שגיאות כתיב נבדקות רק לטקסט (לא למספרים) של 3+ תווים.
  fz := d = '' and char_length(qn) >= 3 and qn ~ '[^0-9 ]';

  return query
  with
  lc as (
    select l, public.crm_search_norm(concat_ws(' ', l.full_name, l.first_name, l.last_name, l.business_name)) as nm,
           public.crm_search_norm(concat_ws(' ', l.full_name, l.first_name, l.last_name, l.email, l.city, l.address,
             l.business_name, l.lead_business_label, l.business_city, l.business_field, l.business_address, l.client_number,
             l.internal_code, l.company, l.job_title, l.requested_field, l.requested_categories, l.requested_area, l.buyer_type,
             l.source, l.status, l.original_source, l.origin_entered_by_name, l.referred_by_agent_name, l.notes,
             l.intake_customer_wants, l.id_number)) as hay
    from public.leads l where not coalesce(l.is_test, false)
  ),
  lh as (
    select c.l, c.nm,
      case when (d <> '' and d in (public.crm_search_digits((c.l).phone), public.crm_search_digits((c.l).phone2)))
                or lower((c.l).email) = lower(q) or replace(lower((c.l).email), 'mailto:', '') = lower(q)
                or lower((c.l).client_number) = lower(q) then 100
           when c.nm = qn then 80
           when public.crm_search_tokens_match(c.nm, toks) then 60
           when public.crm_search_tokens_match(c.hay, toks) or d <> '' then 30
           else 8 end as rk
    from lc c
    where public.crm_search_tokens_match(c.hay, toks)
       or (d <> '' and (public.crm_search_digits((c.l).phone) like '%' || d || '%' or public.crm_search_digits((c.l).phone2) like '%' || d || '%'))
       or (fz and word_similarity(qn, c.nm) >= 0.5)
  ),
  bc as (
    select b, public.crm_search_norm(concat_ws(' ', b.internal_name, b.anon_display_name, b.anonymous_name, b.owner_name, b.legal_name)) as nm,
           public.crm_search_norm(concat_ws(' ', b.internal_name, b.anon_display_name, b.anonymous_name, b.business_number,
             case when q ~ '\D' then b.internal_code end, b.city, b.field, b.owner_name, b.owner_email, b.legal_name, b.category,
             b.subcategory, b.address, b.region, b.website, b.status, b.source, b.original_source, b.origin_entered_by_name,
             b.referred_by_agent_name, b.short_description, b.notes, b.sale_reason, b.sold_to, b.id_number,
             (select concat_ws(' ', s.full_name, s.first_name, s.last_name, s.email, s.business_name, s.lead_business_label)
                from public.leads s where s.id = b.seller_id))) as hay
    from public.businesses b where not coalesce(b.is_test, false)
  ),
  bh as (
    select c.b, c.nm,
      case when (d <> '' and d = public.crm_search_digits((c.b).owner_phone))
                or lower((c.b).owner_email) = lower(q) or lower((c.b).business_number) = lower(q) then 100
           when c.nm = qn or public.crm_search_norm((c.b).internal_name) = qn then 80
           when public.crm_search_tokens_match(c.nm, toks) then 60
           when public.crm_search_tokens_match(c.hay, toks) or d <> '' then 30
           else 8 end as rk
    from bc c
    where public.crm_search_tokens_match(c.hay, toks)
       or (d <> '' and (public.crm_search_digits((c.b).owner_phone) like '%' || d || '%'
            or exists (select 1 from public.leads s where s.id = (c.b).seller_id
                         and (public.crm_search_digits(s.phone) like '%' || d || '%' or public.crm_search_digits(s.phone2) like '%' || d || '%'))))
       or (fz and word_similarity(qn, c.nm) >= 0.5)
  ),
  hits as (
    select 'lead'::text as k, (h.l).id as rid,
           coalesce(nullif(btrim(regexp_replace((h.l).full_name, '\s+', ' ', 'g')), ''), nullif(btrim(concat_ws(' ', btrim((h.l).first_name), btrim((h.l).last_name))), ''), (h.l).business_name, 'ללא שם') as ttl,
           concat_ws(' · ', nullif((h.l).phone, ''), nullif((h.l).client_number, ''),
                     case when (h.l).type::text = 'seller' and nullif((h.l).business_name, '') is not null then 'עסק: ' || (h.l).business_name end,
                     nullif((h.l).status, ''), nullif(btrim((h.l).city), '')) as sub,
           case when (h.l).type::text = 'seller' then 'בעל עסק'
                when (h.l).type::text = 'partner' or (h.l).buyer_type ilike '%משקיע%' then 'משקיע' else 'קונה' end as bdg,
           case when (h.l).website_intake_stage = 'new' then 'ליד חדש מהאתר' end as xb,
           coalesce((h.l).is_archived, false) as arch,
           (public.crm_search_lead_place(h.l)->>'page') || '?open=' || (h.l).id::text as hr,
           h.rk - (case when coalesce((h.l).is_archived, false) then 5 else 0 end) as rk,
           coalesce((h.l).updated_at, (h.l).created_at) as upd,
           public.crm_search_lead_card(h.l) || ' · ' || (public.crm_search_lead_place(h.l)->>'place') as loc,
           public.crm_search_digits((h.l).phone) as pd, null::uuid as sel, h.rk = 8 as isfz
    from lh h
    union all
    select 'business', (h.b).id,
           coalesce(nullif(btrim(regexp_replace((h.b).internal_name, '\s+', ' ', 'g')), ''), nullif(btrim((h.b).anon_display_name), ''), nullif(btrim((h.b).anonymous_name), ''), (h.b).field, 'עסק'),
           concat_ws(' · ', nullif((h.b).business_number, ''),
                     case when nullif(btrim((h.b).internal_name), '') is not null and nullif(btrim((h.b).anon_display_name), '') is not null
                               and (h.b).anon_display_name <> (h.b).internal_name then 'אנונימי: ' || (h.b).anon_display_name end,
                     case when nullif((h.b).owner_name, '') is not null then 'בעלים: ' || btrim((h.b).owner_name) end,
                     nullif((h.b).owner_phone, ''), nullif((h.b).city, '')),
           'עסק',
           case when public.crm_search_tokens_match(public.crm_search_norm((h.b).owner_name), toks)
                     and not public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', (h.b).internal_name, (h.b).anon_display_name)), toks)
                then 'נמצא לפי בעל העסק' end,
           coalesce((h.b).is_archived, false),
           'businesses.html?open=' || (h.b).id::text,
           h.rk - (case when coalesce((h.b).is_archived, false) then 5 else 0 end),
           coalesce((h.b).updated_at, (h.b).created_at),
           'כרטיס עסק · ' || public.crm_search_biz_place(h.b),
           public.crm_search_digits((h.b).owner_phone), (h.b).seller_id, h.rk = 8
    from bh h
    union all
    -- לידים 2026 (תיבת הייבוא; הרשאות מנהל בלבד לפי הרשאות השורה).
    select 'review', y.id, coalesce(nullif(btrim(regexp_replace(y.full_name, '\s+', ' ', 'g')), ''), 'ליד ללא שם'),
           concat_ws(' · ', nullif(y.phone, ''), nullif(y.email, ''), nullif(y.classification, '')),
           'לידים 2026',
           case when y.is_hidden then 'הוסר מהרשימה' when y.transferred_to_id is not null then 'הועבר לכרטיס' else nullif(y.review_status, '') end,
           false,
           'leads-hub.html?open=' || y.id::text || '&tab=y2026',
           (case when (d <> '' and d = public.crm_search_digits(y.phone)) or lower(y.email) = lower(q) then 100
                 when public.crm_search_norm(y.full_name) = qn then 80
                 when public.crm_search_tokens_match(public.crm_search_norm(y.full_name), toks) then 60
                 when public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', y.full_name, y.email, y.source, y.raw_purpose, y.classification, y.review_status, y.message_content)), toks) or d <> '' then 30
                 else 8 end) - (case when y.is_hidden then 5 else 0 end),
           coalesce(y.received_at, y.created_at),
           'ליד · מסך הלידים · לידים 2026' || case when y.is_hidden then ' (הוסתר)' when y.transferred_to_id is not null then ' (הועבר לכרטיס)' else '' end,
           public.crm_search_digits(y.phone), null::uuid,
           not (public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', y.full_name, y.email, y.source, y.raw_purpose, y.classification, y.review_status, y.message_content)), toks)
                or (d <> '' and public.crm_search_digits(y.phone) like '%' || d || '%'))
    from public.leads_2026_review y
    where public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', y.full_name, y.email, y.source, y.raw_purpose, y.classification, y.review_status, y.message_content)), toks)
       or (d <> '' and public.crm_search_digits(y.phone) like '%' || d || '%')
       or (fz and word_similarity(qn, public.crm_search_norm(y.full_name)) >= 0.5)
    union all
    select 'broker', r.id,
           coalesce(nullif(btrim(regexp_replace(r.full_name, '\s+', ' ', 'g')), ''), nullif(btrim(concat_ws(' ', btrim(r.first_name), btrim(r.last_name))), ''), 'מתווך'),
           concat_ws(' · ', nullif(r.phone, ''), nullif(r.office_name, ''), nullif(r.status, ''), nullif(r.city, '')),
           'מתווך', null::text, coalesce(r.is_archived, false),
           'brokers.html?open=' || r.id::text,
           (case when (d <> '' and d = public.crm_search_digits(r.phone)) or lower(r.email) = lower(q) then 100
                 when public.crm_search_norm(concat_ws(' ', r.full_name, r.first_name, r.last_name)) = qn then 80
                 when public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', r.full_name, r.first_name, r.last_name, r.office_name)), toks) then 60
                 when public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', r.full_name, r.first_name, r.last_name, r.office_name, r.email, r.city, r.looking_for, r.notes, r.status)), toks) or d <> '' then 30
                 else 8 end) - (case when coalesce(r.is_archived, false) then 5 else 0 end),
           coalesce(r.updated_at, r.created_at),
           'כרטיס מתווך · ' || case when coalesce(r.is_archived, false) then 'ארכיון המתווכים' else 'מסך המתווכים' end,
           public.crm_search_digits(r.phone), null::uuid,
           not (public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', r.full_name, r.first_name, r.last_name, r.office_name, r.email, r.city, r.looking_for, r.notes, r.status)), toks)
                or (d <> '' and public.crm_search_digits(r.phone) like '%' || d || '%'))
    from public.brokers r
    where public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', r.full_name, r.first_name, r.last_name, r.office_name, r.email, r.city, r.looking_for, r.notes, r.status)), toks)
       or (d <> '' and public.crm_search_digits(r.phone) like '%' || d || '%')
       or (fz and word_similarity(qn, public.crm_search_norm(concat_ws(' ', r.full_name, r.first_name, r.last_name))) >= 0.5)
    union all
    select 'training', t.id, coalesce(nullif(btrim(concat_ws(' ', btrim(t.first_name), btrim(t.last_name))), ''), 'ללא שם'),
           concat_ws(' · ', nullif(t.phone, ''), nullif(t.registration_number, ''), nullif(t.status, '')),
           'מתעניין בהכשרה', null::text, coalesce(t.is_archived, false),
           'training-admin.html?open=' || t.id::text,
           (case when (d <> '' and d = public.crm_search_digits(t.phone)) or lower(t.email) = lower(q) then 100
                 when public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', t.first_name, t.last_name)), toks) then 60
                 when public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', t.first_name, t.last_name, t.email, t.address, t.registration_number, t.status)), toks) or d <> '' then 30
                 else 8 end) - (case when coalesce(t.is_archived, false) then 5 else 0 end),
           coalesce(t.updated_at, t.created_at),
           'מתעניין בהכשרה · מסך הכשרות ומתעניינים' || case when coalesce(t.is_archived, false) then ' (ארכיון)' else '' end,
           public.crm_search_digits(t.phone), null::uuid,
           not (public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', t.first_name, t.last_name, t.email, t.address, t.registration_number, t.status)), toks)
                or (d <> '' and public.crm_search_digits(t.phone) like '%' || d || '%'))
    from public.training_leads t
    where public.crm_search_tokens_match(public.crm_search_norm(concat_ws(' ', t.first_name, t.last_name, t.email, t.address, t.registration_number, t.status)), toks)
       or (d <> '' and public.crm_search_digits(t.phone) like '%' || d || '%')
       or (fz and word_similarity(qn, public.crm_search_norm(concat_ws(' ', t.first_name, t.last_name))) >= 0.5)
    union all
    select s.kind, s.id, s.title, s.subtitle, s.badge, s.extra_badge, s.is_archived, s.href, s.rank, s.updated_at,
           'נרשם לעדכונים · מסך נרשמים לעדכונים (אתר)' || case when s.is_archived then ' (ארכיון)' else '' end,
           '', null::uuid, false
    from public.crm_global_search_subscribers(q, lim) s
  ),
  -- התאמות "אולי התכוונת" נכנסות רק כשאין לפחות 3 התאמות מדויקות.
  pick as (
    select * from hits h
    where not h.isfz or (select count(*) from hits e where not e.isfz) < 3
    order by h.rk desc, h.upd desc nulls last
    limit lim
  )
  select p.k, p.rid, p.ttl, p.sub, p.bdg,
         case when p.isfz then 'אולי התכוונת' else p.xb end,
         p.arch, p.hr, p.rk, p.upd, p.loc,
         (select jsonb_agg(j) from (
            (select jsonb_build_object('kind', 'business', 'title', coalesce(nullif(btrim(b.internal_name), ''), 'עסק'),
                      'href', 'businesses.html?open=' || b.id::text, 'where', 'כרטיס עסק · ' || public.crm_search_biz_place(b)) j
               from public.businesses b
              where not coalesce(b.is_test, false) and p.k in ('lead', 'broker', 'review', 'training', 'business') and b.id <> p.rid
                and ((char_length(p.pd) >= 9 and public.crm_search_digits(b.owner_phone) = p.pd) or (p.k = 'lead' and b.seller_id = p.rid))
              limit 3)
            union all
            (select jsonb_build_object('kind', 'lead', 'title', coalesce(nullif(btrim(regexp_replace(l.full_name, '\s+', ' ', 'g')), ''), 'ליד'),
                      'href', (public.crm_search_lead_place(l)->>'page') || '?open=' || l.id::text,
                      'where', public.crm_search_lead_card(l) || ' · ' || (public.crm_search_lead_place(l)->>'place'))
               from public.leads l
              where not coalesce(l.is_test, false) and l.id <> p.rid
                and ((char_length(p.pd) >= 9 and p.pd in (public.crm_search_digits(l.phone), public.crm_search_digits(l.phone2))) or l.id = p.sel)
              limit 3)
            union all
            (select jsonb_build_object('kind', 'broker', 'title', coalesce(nullif(btrim(r.full_name), ''), 'מתווך'),
                      'href', 'brokers.html?open=' || r.id::text, 'where', 'כרטיס מתווך · מסך המתווכים')
               from public.brokers r
              where p.k <> 'broker' and char_length(p.pd) >= 9 and public.crm_search_digits(r.phone) = p.pd
              limit 2)
          ) z),
         p.isfz
  from pick p
  order by p.rk desc, p.upd desc nulls last;
end $$;

revoke execute on function public.crm_global_search(text, integer) from anon, public;
grant execute on function public.crm_global_search(text, integer) to authenticated, service_role;
comment on function public.crm_global_search(text, integer) is
  'Shared CRM search v3 (10.12.2026): token + Hebrew-normalized + fuzzy, location and linked cards. SECURITY INVOKER.';
