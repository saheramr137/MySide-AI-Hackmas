import { flushSync } from "react-dom";

/**
 * Applies a state update so that elements sharing a `viewTransitionName` move between their old and
 * new positions. Applies it immediately without browser support or when reduced motion is requested.
 */
export function withViewTransition(update: () => void): void {
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // Behind an open sheet nobody would see it, and WebKit crashes when both animate.
  const isCovered = document.querySelector('[role="dialog"]') !== null;
  if (!("startViewTransition" in document) || reducedMotion || isCovered) {
    update();
    return;
  }
  const { ready } = document.startViewTransition(() => flushSync(update));
  // One that begins while another is still moving ends that one, which the browser reports as a failure. The change itself is made either way.
  ready.catch(() => undefined);
}
