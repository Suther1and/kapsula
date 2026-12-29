// Local spatial motion: never derive the desktop choreography from OS animation settings.
export const SPRING_SONA = { type: 'spring', duration: 0.45, bounce: 0.16 } as const;
export const SPRING_SOFT = { type: 'spring', duration: 0.55, bounce: 0.12 } as const;
export const TAP_SONA = { scale: 0.97, transition: { duration: 0.08 } };
export const QUICK_SONA = { duration: 0.16, ease: [0.23, 1, 0.32, 1] } as const;
export const SLIDE_SONA = { duration: 0.24, ease: [0.22, 1, 0.36, 1] } as const;
