import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../src/types/database';

// Repository factories take the full Supabase client, whose Postgrest
// builder types cannot be reproduced by a structural fake (attempting
// it produces excessively deep type instantiation). Tests therefore
// build a fake implementing only the surface the exercised repository
// methods call, and this single documented boundary converts it.
// Runtime assertions in each suite verify the fake's behaviour; no
// production code uses this helper.
export function fakeSupabaseClient<T extends object>(
  fake: T
): SupabaseClient<Database> {
  return fake as unknown as SupabaseClient<Database>;
}
