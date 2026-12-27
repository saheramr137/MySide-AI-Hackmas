/** Whether the person asked their system for less motion. */
export const prefersStill = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true;

/** Slow at both ends. Takes and returns 0 to 1. */
export const easeInOut = (progress: number) =>
  progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
