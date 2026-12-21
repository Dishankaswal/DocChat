// Auth data-access: sign in/up, password reset, resend verification
// and recovery-password update. Redirects point back at this origin;
// Supabase still requires the URL on its dashboard allow-list, and
// CAPTCHA (if enabled there) is a dashboard setting — see README.
import supabase from '../supabaseClient';

export function createAuthRepository(client = supabase, origin) {
  const redirectTo =
    origin ??
    (typeof window !== 'undefined' ? window.location.origin : undefined);

  return {
    signIn: ({ email, password }) =>
      client.auth.signInWithPassword({ email, password }),

    signUp: ({ email, password, firstName, lastName }) =>
      client.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            first_name: firstName,
            last_name: lastName,
            full_name: `${firstName} ${lastName}`,
          },
        },
      }),

    requestPasswordReset: (email) =>
      client.auth.resetPasswordForEmail(email, { redirectTo }),

    resendVerification: (email) =>
      client.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: redirectTo },
      }),

    updatePassword: (password) => client.auth.updateUser({ password }),
  };
}

export const authRepository = createAuthRepository();
