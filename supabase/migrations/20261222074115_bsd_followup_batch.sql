create or replace function public.bsd_followup_apply_batch(p_table text,p_id uuid,p_actions jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare x jsonb; results jsonb:='[]'::jsonb; r jsonb;
begin
 if auth.uid() is null or not public.is_active_user() or not public.is_admin() then raise exception 'אין הרשאה'; end if;
 if jsonb_typeof(p_actions) is distinct from 'array' or jsonb_array_length(p_actions) not between 1 and 3 then raise exception 'פעולות לא תקינות';end if;
 for x in select value from jsonb_array_elements(p_actions) loop
   r:=public.bsd_followup_apply((x->>'request')::uuid,p_table,p_id,x->>'action',coalesce(x->>'note',''),(x->>'due')::date,(x->>'time')::time);
   results:=results||jsonb_build_array(r);
 end loop;
 return results;
end $$;
revoke all on function public.bsd_followup_apply_batch(text,uuid,jsonb) from public,anon;
grant execute on function public.bsd_followup_apply_batch(text,uuid,jsonb) to authenticated;

