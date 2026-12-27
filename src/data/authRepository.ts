// Auth data-access: sign in/up, password reset, resend verification
// and recovery-password update. Redirects point back at this origin;
// Supabase still requires the URL on its dashboard allow-list, and
// CAPTCHA (if enabled there) is a dashboard setting — see README.
import type { SupabaseClient } from '@supabase/supabase-js';
import supabase from '../supabaseClient';
import { validateUsername } from '../utils/username';
import type { Database } from '../types/database';
import type { DeleteAccountRequest, DeleteAccountResponse } from '../types/api';

export interface SignInInput {
  email: string;
  password: string;
  captchaToken?: string;
}

export interface SignUpInput extends SignInInput {
  firstName: string;
  lastName: string;
}

export function createAuthRepository(client: SupabaseClient<Database> = supabase, origin?: string) {
  const redirectTo =
    origin ??
    (typeof window !== 'undefined' ? window.location.origin : undefined);

  return {
    signIn: ({ email, password, captchaToken }: SignInInput) =>
      client.auth.signInWithPassword({ email, password, options: captchaToken ? { captchaToken } : undefined }),

    signUp: ({ email, password, firstName, lastName, captchaToken }: SignUpInput) =>
      client.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: redirectTo,
          captchaToken: captchaToken || undefined,
          data: {
            first_name: firstName,
            last_name: lastName,
            full_name: `${firstName} ${lastName}`,
          },
        },
      }),

    requestPasswordReset: (email: string, captchaToken?: string) =>
      client.auth.resetPasswordForEmail(email, { redirectTo, captchaToken: captchaToken || undefined }),

    resendVerification: (email: string, captchaToken?: string) =>
      client.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: redirectTo, captchaToken: captchaToken || undefined },
      }),

    updatePassword: (password: string) => client.auth.updateUser({ password }),

    // Persist the profile username in the signed-in user's own
    // metadata. Validation runs again here so no caller can write
    // an unchecked value, and the server only ever updates the
    // account that owns the current session.
    updateUsername: async (value: string): Promise<string> => {
      const { username, error } = validateUsername(value);
      if (error) throw new Error(error);
      const result = await client.auth.updateUser({ data: { username } });
      if (result?.error) throw result.error;
      return username;
    },

    // Server function verifies session + password and uses the
    // secret key from Netlify env only; 501 when not enabled.
    deleteAccount: async (password: string, captchaToken?: string, fetchImpl: typeof fetch = fetch): Promise<DeleteAccountResponse> => {
      const { data: { session } } = await client.auth.getSession();
      if (!session) throw new Error('Please sign in again to delete your account.');
      const response = await fetchImpl('/.netlify/functions/delete-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ confirm: 'DELETE', password, ...(captchaToken ? { captchaToken } : {}) } satisfies DeleteAccountRequest),
      });
      const payload = (await response.json().catch(() => ({}))) as DeleteAccountResponse;
      if (!response.ok) throw new Error(payload.error || 'Account deletion failed.');
      await client.auth.signOut({ scope: 'local' }).catch(() => {});
      return payload;
    },
  };
}

export const authRepository = createAuthRepository();

export type AuthRepository = ReturnType<typeof createAuthRepository>;
