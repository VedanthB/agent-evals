/**
 * The motion policy (apps/web/DESIGN.md): a short ease-out for entrances and state changes,
 * and one soft spring for elements that slide between positions. `MotionConfig` in App.vue
 * turns transforms off when the reader prefers reduced motion.
 */
export const ease = { duration: 0.2, ease: 'easeOut' } as const;

export const spring = { type: 'spring', bounce: 0.15, duration: 0.35 } as const;

/** Entrance timing for the nth item of a group that appears one after another. */
export function stagger(index: number, startDelay = 0) {
  return { ...ease, delay: startDelay + 0.04 * index };
}
