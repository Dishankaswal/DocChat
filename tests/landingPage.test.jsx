// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import LandingPage from '../src/components/LandingPage.jsx';

afterEach(cleanup);

describe('landing page', () => {
  it('shows hero, sections, privacy and FAQ with working actions', () => {
    const onSignIn = vi.fn();
    const onGetStarted = vi.fn();
    const onDemo = vi.fn();
    render(<LandingPage onSignIn={onSignIn} onGetStarted={onGetStarted} onDemo={onDemo} />);

    expect(screen.getByRole('heading', { name: /Chat with your documents/i })).toBeTruthy();
    for (const heading of [/four steps/i, /easier to trust/i, /sample lease/i, /documents pile up/i, /Privacy, in plain English/i, /Common questions/i]) {
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    }
    expect(screen.getByText(/page 2, section 3/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Get started' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try the guided demo' }));
    expect(onSignIn).toHaveBeenCalledOnce();
    expect(onGetStarted).toHaveBeenCalledOnce();
    expect(onDemo).toHaveBeenCalledOnce();
  });
});
