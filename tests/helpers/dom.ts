// querySelector returns null when absent; tests that require the
// element fail here with a clear message instead of a TypeError on
// the next property access.
export function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('expected element to exist');
  }
  return value;
}

// Full MediaQueryList shape for matchMedia stubs; only `matches`
// and `media` vary, listeners are inert.
export function matchMediaMock(
  matches: boolean | ((query: string) => boolean)
): typeof window.matchMedia {
  return (query: string): MediaQueryList => ({
    matches: typeof matches === 'function' ? matches(query) : matches,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  });
}

// Full DOMRect shape for getBoundingClientRect stubs.
export function domRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left, y: top, left, top, width, height,
    right: left + width, bottom: top + height,
    toJSON() { return { x: left, y: top, left, top, width, height, right: left + width, bottom: top + height }; },
  };
}
