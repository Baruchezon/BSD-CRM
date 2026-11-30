BEGIN;

ALTER TABLE public.businesses
  ADD COLUMN public_listing_photo_paths text[],
  ADD COLUMN public_listing_use_generic_copy boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT bsd_public_listing_gallery_limit CHECK (
    public_listing_photo_paths IS NULL OR (
      cardinality(public_listing_photo_paths) <= 4
      AND (cardinality(public_listing_photo_paths) = 0 OR array_ndims(public_listing_photo_paths) = 1)
      AND coalesce(array_lower(public_listing_photo_paths, 1), 1) = 1
      AND array_position(public_listing_photo_paths, NULL) IS NULL
      AND (public_listing_photo_paths[1] IS NULL OR public_listing_photo_paths[1]
        ~ ('^public-listings/' || id::text || '/[0-9a-f-]{36}[.](png|jpg|jpeg|webp)$'))
      AND (public_listing_photo_paths[2] IS NULL OR public_listing_photo_paths[2]
        ~ ('^public-listings/' || id::text || '/[0-9a-f-]{36}[.](png|jpg|jpeg|webp)$'))
      AND (public_listing_photo_paths[3] IS NULL OR public_listing_photo_paths[3]
        ~ ('^public-listings/' || id::text || '/[0-9a-f-]{36}[.](png|jpg|jpeg|webp)$'))
      AND (public_listing_photo_paths[4] IS NULL OR public_listing_photo_paths[4]
        ~ ('^public-listings/' || id::text || '/[0-9a-f-]{36}[.](png|jpg|jpeg|webp)$'))
    )
  );

CREATE OR REPLACE VIEW public.public_business_listings AS
 SELECT id,
    field,
    category,
    subcategory,
    region,
    years_active,
    annual_revenue,
    employees_count,
    CASE WHEN b.public_listing_use_generic_copy THEN 'עסק למכירה' ELSE anon_display_name END AS anon_display_name,
    CASE WHEN b.public_listing_use_generic_copy THEN 'פרטים נוספים יימסרו בשיחה דיסקרטית.' ELSE anon_summary END AS short_description,
        CASE
            WHEN anon_card_show_price THEN asking_price
            ELSE NULL::numeric
        END AS asking_price,
    created_at,
    business_number,
    public_listing_published_at AS published_at,
    (EXISTS ( SELECT 1
           FROM business_sale_files sf
          WHERE sf.business_id = b.id AND sf.status = 'active'::text AND sf.category <> 'business_photo'::text)) AS has_sale_file,
    NULLIF(TRIM(BOTH FROM COALESCE(internal_business_summary, ''::text)), ''::text) IS NOT NULL OR (EXISTS ( SELECT 1
           FROM business_sale_files sf
          WHERE sf.business_id = b.id AND sf.status = 'active'::text AND sf.category = 'exec_summary'::text AND COALESCE(sf.document_type, ''::text) <> 'anonymous_summary'::text)) AS has_full_summary,
    NULLIF(TRIM(BOTH FROM COALESCE(anon_summary, ''::text)), ''::text) IS NOT NULL OR (EXISTS ( SELECT 1
           FROM business_sale_files sf
          WHERE sf.business_id = b.id AND sf.status = 'active'::text AND (sf.category = 'anon_presentation'::text OR sf.category = 'exec_summary'::text AND sf.document_type = 'anonymous_summary'::text))) AS has_anonymous_summary,
    (EXISTS ( SELECT 1
           FROM business_sale_files sf
          WHERE sf.business_id = b.id AND sf.status = 'active'::text AND (sf.category = 'economic_analysis'::text OR sf.document_type = 'economic_analysis'::text OR sf.file_name ~~* '%ניתוח כלכלי%'::text OR sf.file_name ~~* '%economic analysis%'::text))) AS has_economic_analysis,
    (EXISTS ( SELECT 1
           FROM business_sale_files sf
          WHERE sf.business_id = b.id AND sf.status = 'active'::text AND (sf.category = 'valuation'::text OR sf.document_type = 'valuation'::text OR sf.file_name ~~* '%הערכת שווי%'::text OR sf.file_name ~~* '%valuation%'::text))) AS has_valuation,
    b.public_listing_image_path AS public_image_path,
    CASE WHEN NOT b.public_listing_use_generic_copy THEN b.public_listing_marketing_title END AS public_marketing_title,
    CASE WHEN NOT b.public_listing_use_generic_copy THEN b.public_listing_marketing_text END AS public_marketing_text,
    coalesce(b.public_listing_photo_paths[1] = b.public_listing_image_path, false) AS has_curated_gallery_cover
   FROM businesses b
  WHERE public_listing_active = true AND (anon_card_active = true OR b.public_listing_use_generic_copy) AND listing_status = 'active'::text AND NOT is_archived AND crm_stage IS NULL;

-- A generic website listing never reveals the shared copy. Keep the guard for
-- every listing that exposes that copy, including the authorized agent channel.
create or replace function public.bsd_check_anon_fields_for_identifiers()
returns trigger
language plpgsql
as $$
declare
  identifiers text[];
  ident text;
  haystack text;
begin
  if not (coalesce(new.anon_card_active, false) or
    (coalesce(new.public_listing_active, false) and not new.public_listing_use_generic_copy)) then
    return new;
  end if;

  identifiers := array_remove(array[
    new.internal_name, new.anonymous_name, new.owner_name,
    new.owner_phone, new.owner_email, new.website, new.address
  ], null);

  haystack := lower(coalesce(new.anon_summary, '') || ' ' || coalesce(new.anon_display_name, ''));

  foreach ident in array identifiers loop
    if length(trim(ident)) >= 3 and haystack like '%' || lower(trim(ident)) || '%' then
      raise exception 'anon_summary/anon_display_name contains an identifying value ("%") while anon_card_active or public_listing_active is true - blocked at the database level', ident
        using errcode = '23514';
    end if;
  end loop;

  return new;
end;
$$;

COMMIT;
