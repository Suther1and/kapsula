// On Windows, turning off OS window minimize/maximize animations ("Visual Effects")
// flips Chromium's `(prefers-reduced-motion: reduce)` media query to true and silently
// disables every in-app animation (Framer Motion, Animate UI, lucide-animated, NumberFlow).
// Running this module first ensures Kapsula's own micro-animations stay active unless
// explicitly disabled inside the app (`data-motion="reduced"`).
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  document.documentElement.dataset.motion ??= 'alive';
  const nativeMatchMedia = window.matchMedia.bind(window);
  window.matchMedia = (query: string): MediaQueryList => {
    const mql = nativeMatchMedia(query);
    // Motion uses the boolean form; other controls query an explicit value.
    // Only override standalone motion queries, not unrelated viewport tests.
    const motion = /^\s*\(\s*prefers-reduced-motion\s*(?::\s*(reduce|no-preference)\s*)?\)\s*$/i.exec(query);
    if (motion) {
      const inverse = motion[1]?.toLowerCase() === 'no-preference';
      return new Proxy(mql, {
        get(target, prop) {
          if (prop === 'matches') {
            return (document.documentElement.dataset.motion === 'reduced') !== inverse;
          }
          const val = Reflect.get(target, prop);
          return typeof val === 'function' ? val.bind(target) : val;
        },
      });
    }
    return mql;
  };
}

export {};
