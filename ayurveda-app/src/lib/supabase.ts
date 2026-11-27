import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public project credentials — safe to hardcode (anon key is intentionally public).
// Falls back to these if env vars are not injected at build time.
const FALLBACK_URL = 'https://netbryigkvdkzgikaees.supabase.co';
const FALLBACK_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ldGJyeWlna3Zka3pnaWthZWVzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3ODQ4MTUsImV4cCI6MjExMTM2MDgxNX0.TFgKuToNTUyktY40RRMwQf7E9Y6QpjFm9XmBe6AuPwI';

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  FALLBACK_URL;

const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  FALLBACK_ANON_KEY;

export const MEDICINE_IMAGES_BUCKET = 'medicine-images';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseAnonKey.includes('your-supabase-anon-key'),
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;
