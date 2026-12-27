// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRoute, safeNext } from '../src/utils/navigation.ts';

const fetchFunction = vi.hoisted(() => vi.fn());

vi.mock('../src/supabaseClient.ts', () => ({
  default: { from: vi.fn() },
}));
vi.mock('../src/utils/authHeaders.ts', () => ({ fetchFunction }));

const { default: BenchmarkPage } = await import(
  '../src/components/BenchmarkPage.tsx'
);

beforeEach(() => {
  fetchFunction.mockReset();
});

afterEach(() => {
  cleanup();
  document.head
    .querySelectorAll('meta[name="robots"]')
    .forEach((meta) => meta.remove());
});

describe('benchmark route', () => {
  it('parses /app/eval as an authenticated app view', () => {
    const route = parseRoute({
      pathname: '/app/eval',
      search: '',
      hash: '',
    });
    expect(route).toMatchObject({ name: 'app', view: 'eval', chatId: null });
    expect(safeNext('/app/eval')).toBe('/app/eval');
  });

  it('keeps Run disabled when the server denies operator access', async () => {
    fetchFunction.mockResolvedValue(
      Response.json(
        { error: 'restricted', code: 'benchmark_operator_required' },
        { status: 403 }
      )
    );
    render(<BenchmarkPage userId="user-1" onBack={() => {}} />);
    expect(
      await screen.findByText(
        'Benchmark access is restricted to authorised operators.'
      )
    ).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Run benchmark' }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
    expect(
      document.head.querySelector('meta[name="robots"]')?.getAttribute('content')
    ).toBe('noindex, nofollow');
    // Only the authorisation probe ran; no benchmark chat request.
    expect(fetchFunction).toHaveBeenCalledTimes(1);
    expect(fetchFunction.mock.calls[0][1]).toEqual({
      action: 'benchmark-authorize',
    });
  });

  it('enables Run only after server authorisation and explicit click', async () => {
    fetchFunction.mockResolvedValue(Response.json({ authorized: true }));
    render(<BenchmarkPage userId="user-1" onBack={() => {}} />);
    const runButton = (await screen.findByRole('button', {
      name: 'Run benchmark',
    })) as HTMLButtonElement;
    await waitFor(() => expect(runButton.disabled).toBe(false));
    expect(fetchFunction).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Back to workspace' }));
    expect(fetchFunction).toHaveBeenCalledTimes(1);
  });
});
