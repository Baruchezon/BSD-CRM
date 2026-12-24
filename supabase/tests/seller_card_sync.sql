-- In-memory row fixtures only. Run after the seller-fields migration.
do $$
declare b public.businesses; l public.leads; v public.businesses;
begin
 l.id:=gen_random_uuid(); l.type:='seller'; l.agreement_signed:=true; l.agreement_number:='sample';
 l.agreement_status:='יש הסכם חתום'; l.agreement_pdf_path:='sample.pdf'; l.id_number:='012345678';
 l.entity_type:='עוסק מורשה'; l.company:='Test'; l.address:='Mail'; l.city:='Mail City';
 b.id:=l.id;b.address:='Store';b.city:='Store City';b.owner_name:='Edited'; b.asking_price:=123;
 v:=business_card_private.seller_fields(b,l);
 if v.id_number is distinct from l.id_number or v.entity_type is distinct from l.entity_type
    or v.signer_address is distinct from l.address or v.signer_city is distinct from l.city
    or v.city<>b.city or v.address<>b.address or v.owner_name<>'Edited' or v.asking_price<>123
    or v.legal_name is distinct from l.company then raise exception 'copy'; end if;
 if business_card_private.seller_fields(v,l) is distinct from v then raise exception 'repeat';end if;
 b.agreement_number:='DIFFERENT';
 if business_card_private.seller_fields(b,l) is distinct from b then raise exception 'number mismatch';end if;
 b.agreement_number:=l.agreement_number; b.id_number:='111111111';
 if business_card_private.seller_fields(b,l) is distinct from b then raise exception 'registration mismatch';end if;
 b.id_number:=null; l.type:='buyer';
 if business_card_private.seller_fields(b,l) is distinct from b then raise exception 'buyer'; end if;
end $$;
