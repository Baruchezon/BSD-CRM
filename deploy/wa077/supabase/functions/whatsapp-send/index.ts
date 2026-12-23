import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { cachedEnv, readConfig } from '../_shared/whatsapp.ts';
import { createStore } from '../_shared/whatsapp-store.ts';
import { createSendHandler } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const store: any = createStore(service);

// Access checks run AS THE CALLER (auth.uid()), with the same SQL helpers the CRM's RLS uses.
const asUser = (jwt: string) => createClient(url, anonKey, { global: { headers: { Authorization: 'Bearer ' + jwt } }, auth: { persistSession: false } });
const rpcBool = async (jwt: string, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await asUser(jwt).rpc(fn, args);
  return !error && data === true;
};
const origins = (Deno.env.get('WHATSAPP_ORIGINS') || 'https://baruchezon.github.io,https://bsd-crm.vercel.app').split(',').map(s => s.trim()).filter(Boolean);

const getEnv = cachedEnv(service);
Deno.serve(async (req) => {
 const env=await getEnv(),cfg=readConfig(env);
 // The manual CRM endpoint requires a user JWT, role, access to the target and a deliberate send action.
 // The global test gate stays in place for automatic messaging and background workers.
 if(cfg.mode==='dry_run'&&cfg.provider==='twilio'&&cfg.twilio.from==='972774446707'&&env('WHATSAPP_MANUAL_077')==='enabled')cfg.mode='live';
 return createSendHandler({
  db:service, cfg, store, fetch, origins,
  access: {
    estateTransfers: (jwt: string, broker: string, entries: string[]) => rpcBool(jwt, 'broker_estate_followup_allowed', { p_broker: broker, p_entries: entries }),
    record: (jwt, table, id) => rpcBool(jwt, 'wa_record_access', { p_table: table, p_id: id }),
    conversation: (jwt, id) => rpcBool(jwt, 'wa_conversation_access', { p_conversation_id: id }),
    storagePath: (jwt, path) => rpcBool(jwt, 'wa_storage_path_access', { p_path: path }),
  },
})(req);
});
