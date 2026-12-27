import { useEffect, useEffectEvent, type RefObject } from "react";

/** A picture that takes longer than this to draw would hold up scrolling and typing. */
const AFFORDABLE_MS = 5;
/** What a device that cannot afford every frame gets instead. */
const RELAXED_FRAME_MS = 1000 / 30;

/**
 * Draws ambient motion only while it can be seen: not when its element is off screen or the tab is hidden.
 * `draw` gets the seconds of motion so far, which stand still during a pause. When motion is off it still
 * draws once, and again when the size changes, so a picture is always there.
 * Slow devices get fewer frames, found by measuring rather than by guessing from their name.
 */
export function useAmbientFrames(
  element: RefObject<Element | null>,
  isMoving: boolean,
  draw: (seconds: number) => void,
) {
  const paint = useEffectEvent(draw);

  useEffect(() => {
    const target = element.current;
    if (!target) return;
    let frame = 0;
    let last = 0;
    let seconds = 0;
    let cost = 0;
    let isSeen = false;

    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      if (cost > AFFORDABLE_MS && now - last < RELAXED_FRAME_MS - 2) return;
      // A long gap is a pause, not a leap.
      seconds += Math.min(now - last, 100) / 1000;
      last = now;
      const began = performance.now();
      paint(seconds);
      cost += (performance.now() - began - cost) * 0.1;
    };
    const update = () => {
      cancelAnimationFrame(frame);
      if (isMoving && isSeen && !document.hidden) frame = requestAnimationFrame(step);
    };

    const seen = new IntersectionObserver(([entry]) => {
      isSeen = entry?.isIntersecting ?? false;
      update();
    });
    const resized = new ResizeObserver(() => paint(seconds));
    seen.observe(target);
    resized.observe(target);
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [element, isMoving]);
}
