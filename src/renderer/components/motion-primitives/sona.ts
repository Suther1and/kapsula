// Local spatial motion: unified Sona physics across every desktop & HUD control.
// Never derive Kapsula's own motion from OS reduced-motion settings (controlled via html[data-motion]).
export const SPRING_SONA = { type: 'spring', duration: 0.45, bounce: 0.16 } as const;
export const SPRING_SOFT = { type: 'spring', duration: 0.55, bounce: 0.12 } as const;
export const TAP_SONA = { scale: 0.97, transition: { duration: 0.08 } } as const;
export const QUICK_SONA = { duration: 0.16, ease: [0.23, 1, 0.32, 1] } as const;
export const SLIDE_SONA = { duration: 0.24, ease: [0.22, 1, 0.36, 1] } as const;

export const SECTION_ENTER_TRANSITION = {
  ...SPRING_SONA,
  opacity: { duration: 0.2, ease: [0.23, 1, 0.32, 1] as const },
} as const;

export const SECTION_EXIT_TRANSITION = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1] as const,
} as const;

