import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function cleanEnv(val: string | undefined): string {
  return (val || '').trim().replace(/^['"]|['"]$/g, '');
}

const supabaseUrl = cleanEnv(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL).replace(/\/+$/, '');
const serviceRoleKey = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);

export const STORAGE_BUCKET = cleanEnv(process.env.SUPABASE_STORAGE_BUCKET) || 'anexos-ocorrencias';
export const isSupabaseAdminConfigured = Boolean(supabaseUrl && serviceRoleKey);

let adminClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (!isSupabaseAdminConfigured) {
    throw new Error(
      'BAD_REQUEST: Supabase não configurado no servidor. Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.'
    );
  }
  if (!adminClient) {
    adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return adminClient;
}
