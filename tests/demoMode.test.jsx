// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

afterEach(cleanup);
import DemoMode from '../src/components/DemoMode.jsx';
import ErrorBoundary from '../src/components/ErrorBoundary.jsx';

describe('guided demo', () => {
  it('answers a sample question with citations and no sign-in', () => {
    render(<DemoMode onExit={() => {}} />);
    fireEvent.click(screen.getByText('How much is the rent and when is it paid?'));
    expect(screen.getAllByText(/AUD 650 per week/)[0]).toBeTruthy();
    expect(screen.getByLabelText('Sources')).toBeTruthy();
  });

  it('exits back to sign in', () => {
    const onExit = vi.fn();
    render(<DemoMode onExit={onExit} />);
    fireEvent.click(screen.getByText('Back to sign in'));
    expect(onExit).toHaveBeenCalledOnce();
  });
});

describe('error boundary', () => {
  it('shows a recovery screen instead of a blank page', () => {
    const Boom = () => { throw new Error('boom'); };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    spy.mockRestore();
  });
});
