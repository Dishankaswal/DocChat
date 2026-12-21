// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
import DemoMode from '../src/components/DemoMode.jsx';
import ErrorBoundary from '../src/components/ErrorBoundary.jsx';

describe('guided demo', () => {
  it('answers a sample question via the demo endpoint with citations', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        answer: 'Rent is AUD 650 per week, payable fortnightly in advance. [2]',
        citations: [
          {
            citation: 2,
            chunkIndex: 1,
            fileName: 'sample-lease-agreement.txt',
            content: 'Term and rent: Rent is AUD 650 per week.',
          },
        ],
        source: 'gemini',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<DemoMode onExit={() => {}} />);
    fireEvent.click(screen.getByText('How much is the rent and when is it paid?'));
    expect(await screen.findByText(/payable fortnightly in advance/)).toBeTruthy();
    expect(screen.getByLabelText('Sources')).toBeTruthy();
    const [, options] = fetchMock.mock.calls[0];
    expect(JSON.parse(options.body)).toMatchObject({
      action: 'demo',
      question: 'How much is the rent and when is it paid?',
    });
    // No API key or auth token is sent from the browser.
    expect(options.headers.Authorization).toBeUndefined();
  });

  it('falls back to a local answer when the endpoint is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<DemoMode onExit={() => {}} />);
    fireEvent.change(screen.getByLabelText('Ask about the sample lease'), {
      target: { value: 'hello' },
    });
    fireEvent.click(screen.getByLabelText('Send demo question'));
    expect(await screen.findByText(/Hello! I'm the DocChat demo/)).toBeTruthy();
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
