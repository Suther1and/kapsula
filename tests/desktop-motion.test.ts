// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';

it('keeps desktop motion alive for Motion and explicit media queries on Windows', async () => {
  const root = document.documentElement;
  const previous = root.dataset.motion;
  delete root.dataset.motion;
  const listen = vi.fn();
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: !query.includes('no-preference'),
    addEventListener: listen,
  }));
  try {
    await import('@renderer/lib/unlock-motion');
    const motion = window.matchMedia('(prefers-reduced-motion)');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const alive = window.matchMedia('(prefers-reduced-motion: no-preference)');
    expect(root.dataset.motion).toBe('alive');
    expect([motion.matches, reduce.matches, alive.matches]).toEqual([false, false, true]);
    motion.addEventListener('change', () => {});
    expect(listen).toHaveBeenCalledOnce();
    expect(window.matchMedia('(min-width: 700px)').matches).toBe(true);
    root.dataset.motion = 'reduced';
    expect([motion.matches, reduce.matches, alive.matches]).toEqual([true, true, false]);
  } finally {
    if (previous === undefined) delete root.dataset.motion;
    else root.dataset.motion = previous;
    vi.unstubAllGlobals();
  }
});
