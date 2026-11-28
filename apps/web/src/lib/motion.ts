/**
 * The motion policy (apps/web/DESIGN.md): motion marks a change of state, never a page
 * load. A short ease-out for state changes, and one soft spring for indicators that slide
 * between positions. `MotionConfig` in App.vue turns it off for reduced-motion readers.
 */
export const ease = { duration: 0.2, ease: 'easeOut' } as const;

export const spring = { type: 'spring', bounce: 0.15, duration: 0.35 } as const;
