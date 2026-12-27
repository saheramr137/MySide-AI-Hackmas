import { describe, expect, test } from "vitest";
import { CAPTIONS, PIECES, placeOf, WORLDS } from "@/features/landing/arrangements";

const CAPTION_HEIGHT = 1.2;
/** Floating lifts a piece about this much on screen. */
const LIFT = 1.2;
const PIECE = 2;
const LAYER = { width: 27, height: 12 };

describe.each(WORLDS)("the %s arrangement", (world) => {
  const places = PIECES.map(({ id }) => placeOf(world, id));

  test("keeps every caption clear of the pieces", () => {
    for (const caption of CAPTIONS[world]) {
      for (const { y } of places) {
        const isAbove = y + PIECE <= caption.y;
        const isBelow = y - LIFT >= caption.y + CAPTION_HEIGHT;
        expect(isAbove || isBelow).toBe(true);
      }
    }
  });

  test("keeps every piece on the layer and apart from the others", () => {
    for (const [index, { x, y }] of places.entries()) {
      expect(x).toBeGreaterThan(0);
      expect(x + PIECE).toBeLessThan(LAYER.width);
      expect(y + PIECE).toBeLessThan(LAYER.height);
      for (const other of places.slice(index + 1)) {
        expect(Math.hypot(x - other.x, y - other.y)).toBeGreaterThanOrEqual(PIECE);
      }
    }
  });
});
