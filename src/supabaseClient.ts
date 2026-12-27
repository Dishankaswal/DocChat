import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './types/database';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_KEY. Copy .env.example to .env and add your Supabase project values.'
  );
}

// Only the publishable/anon key belongs in the browser. Row Level Security
// (see setup-database.sql and setup-chats-table.sql) protects user data.
// Never put a Supabase service-role/secret key in a VITE_ variable.
const supabase: SupabaseClient<Database> = createClient<Database>(supabaseUrl, supabaseKey);

export default supabase;
