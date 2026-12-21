// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const signInWithPassword = vi.fn();
const signUp = vi.fn();

vi.mock('../src/supabaseClient.js', () => ({
  default: {
    auth: {
      signInWithPassword: (...args) => signInWithPassword(...args),
      signUp: (...args) => signUp(...args),
    },
  },
}));

import Auth, { validateAuthForm } from '../src/components/Auth.jsx';

beforeEach(() => {
  signInWithPassword.mockReset().mockResolvedValue({ error: null });
  signUp.mockReset().mockResolvedValue({ error: null });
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
      isLogin: false,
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
      isLogin: false,
      firstName: 'Jane',
      lastName: 'Smith',
      email: 'jane@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    })).toEqual({});
    expect(validateAuthForm({
      isLogin: true,
      firstName: '',
      lastName: '',
      email: 'jane@example.com',
      password: 'anything',
      confirmPassword: '',
    })).toEqual({});
  });
});

describe('auth screen', () => {
  it('sign in shows Welcome Back with only email and password', () => {
    render(<Auth />);
    expect(screen.getByText('Welcome Back')).toBeTruthy();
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
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    await waitFor(() => expect(signInWithPassword).toHaveBeenCalledOnce());
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'jane@example.com',
      password: 'password123',
    });
  });

  it('show/hide toggles password visibility', () => {
    goToSignUp();
    const password = screen.getByLabelText('Password');
    expect(password.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password.type).toBe('password');
  });
});
