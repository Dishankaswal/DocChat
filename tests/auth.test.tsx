// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const signInWithPassword = vi.fn();
const signUp = vi.fn();
const resetPasswordForEmail = vi.fn();
const resend = vi.fn();
const updateUser = vi.fn();

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      signInWithPassword: (...args: unknown[]) => signInWithPassword(...args),
      signUp: (...args: unknown[]) => signUp(...args),
      resetPasswordForEmail: (...args: unknown[]) => resetPasswordForEmail(...args),
      resend: (...args: unknown[]) => resend(...args),
      updateUser: (...args: unknown[]) => updateUser(...args),
    },
  },
}));

import Auth, { validateAuthForm } from '../src/components/Auth.tsx';

beforeEach(() => {
  signInWithPassword.mockReset().mockResolvedValue({ error: null });
  signUp.mockReset().mockResolvedValue({ error: null });
  resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
  resend.mockReset().mockResolvedValue({ error: null });
  updateUser.mockReset().mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
});

function goToSignUp() {
  render(<Auth />);
  fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }));
}

function fillSignUp({ firstName = 'Jane', lastName = 'Smith', email = 'jane@example.com', password = 'password123', confirmPassword = 'password123' } = {}) {
  fireEvent.change(screen.getByLabelText('First Name'), { target: { value: firstName } });
  fireEvent.change(screen.getByLabelText('Last Name'), { target: { value: lastName } });
  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: confirmPassword } });
}

describe('validateAuthForm', () => {
  it('requires names, valid email, 8+ password and matching confirm on sign up', () => {
    const errors = validateAuthForm({
      isLogin: false, mode: 'signup',
      firstName: ' ',
      lastName: '',
      email: 'not-an-email',
      password: 'short',
      confirmPassword: 'different',
    });
    expect(errors).toEqual({
      firstName: 'First name is required.',
      lastName: 'Last name is required.',
      email: 'Enter a valid email address.',
      password: 'Password must be at least 8 characters.',
      confirmPassword: 'Passwords do not match.',
    });
  });

  it('accepts a complete sign up and a plain sign in', () => {
    expect(validateAuthForm({
      isLogin: false, mode: 'signup',
      firstName: 'Jane',
      lastName: 'Smith',
      email: 'jane@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    })).toEqual({});
    expect(validateAuthForm({
      isLogin: true, mode: 'login',
      firstName: '',
      lastName: '',
      email: 'jane@example.com',
      password: 'anything',
      confirmPassword: '',
    })).toEqual({});
  });
});

describe('auth screen', () => {
  it('sign in shows Welcome back with only email and password', () => {
    render(<Auth />);
    expect(screen.getByText('Welcome back')).toBeTruthy();
    expect(screen.getByLabelText('Email Address')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
    expect(screen.queryByLabelText('First Name')).toBeNull();
    expect(screen.queryByLabelText('Confirm Password')).toBeNull();
  });

  it('sign up asks first name, last name, email, password and confirm password', () => {
    goToSignUp();
    expect(screen.getByRole('heading', { name: 'Create Account' })).toBeTruthy();
    for (const label of ['First Name', 'Last Name', 'Email Address', 'Password', 'Confirm Password']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
  });

  it('shows inline errors and does not call Supabase when sign up is invalid', async () => {
    goToSignUp();
    fillSignUp({ firstName: '', password: 'short', confirmPassword: 'nope-nope' });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(await screen.findByText('First name is required.')).toBeTruthy();
    expect(screen.getByText('Password must be at least 8 characters.')).toBeTruthy();
    expect(screen.getByText('Passwords do not match.')).toBeTruthy();
    expect(signUp).not.toHaveBeenCalled();
  });

  it('passes first, last and full name as Supabase user metadata on sign up', async () => {
    goToSignUp();
    fillSignUp({ firstName: ' Jane ', lastName: ' Smith ' });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    await waitFor(() => expect(signUp).toHaveBeenCalledOnce());
    expect(signUp).toHaveBeenCalledWith({
      email: 'jane@example.com',
      password: 'password123',
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          first_name: 'Jane',
          last_name: 'Smith',
          full_name: 'Jane Smith',
        },
      },
    });
    expect(await screen.findByText(/Sign up successful/)).toBeTruthy();
  });

  it('signs in with email and password', async () => {
    render(<Auth />);
    fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'jane@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(signInWithPassword).toHaveBeenCalledOnce());
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'jane@example.com',
      password: 'password123',
    });
  });

  it('show/hide toggles password visibility', () => {
    goToSignUp();
    const password = screen.getByLabelText<HTMLInputElement>('Password');
    expect(password.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password.type).toBe('password');
  });
});

describe('password reset and resend verification', () => {
  it('forgot password sends a reset link for the entered email', async () => {
    render(<Auth />);
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByRole('heading', { name: 'Forgot your password?' })).toBeTruthy();
    expect(screen.queryByLabelText('Password')).toBeNull();
    fireEvent.change(screen.getByLabelText('Email Address'), {
      target: { value: 'jane@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    await waitFor(() => expect(resetPasswordForEmail).toHaveBeenCalledOnce());
    expect(resetPasswordForEmail).toHaveBeenCalledWith('jane@example.com', {
      redirectTo: window.location.origin,
    });
    expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeTruthy();
  });

  it('resend verification requires an email, then cools down', async () => {
    render(<Auth />);
    fireEvent.click(screen.getByRole('button', { name: 'Resend verification email' }));
    expect(await screen.findByText('Enter your email address first.')).toBeTruthy();
    expect(resend).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Email Address'), {
      target: { value: 'jane@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Resend verification email' }));
    await waitFor(() => expect(resend).toHaveBeenCalledOnce());
    expect(resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'jane@example.com',
      options: { emailRedirectTo: window.location.origin },
    });
    expect(await screen.findByText(/Verification email resent/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Resend verification \(60s\)/ })).toBeTruthy();
  });

  it('shows the privacy notice on the sign-in screen', () => {
    render(<Auth />);
    expect(screen.getByText(/Privacy & how your documents/)).toBeTruthy();
  });
});
