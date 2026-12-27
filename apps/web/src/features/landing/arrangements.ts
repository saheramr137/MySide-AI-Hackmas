/** The example in every arrangement: fourteen cookies, four for Sarah and ten for John. */
export const PIECES = Array.from({ length: 14 }, (_, index) => ({
  id: index,
  owner: index < 4 ? ("sarah" as const) : ("john" as const),
}));

export const WORLDS = ["pickup", "trays", "largest"] as const;
export type World = (typeof WORLDS)[number];

/** Distance between neighbours, in the stage's own unit. A layer is 27 wide and 11 high. */
const STEP = 2.4;

/** Where a piece rests in a world, measured from the world's inline start and top. */
export function placeOf(world: World, index: number): { x: number; y: number } {
  const isSarah = index < 4;
  const own = isSarah ? index : index - 4;
  switch (world) {
    case "pickup": {
      const columns = isSarah ? 2 : 5;
      const start = isSarah ? 1.5 : 13;
      return { x: start + (own % columns) * STEP, y: 4 + Math.floor(own / columns) * STEP };
    }
    case "trays": {
      const inTray = index % 6;
      return {
        x: 1.7 + Math.floor(index / 6) * 8.4 + (inTray % 3) * STEP,
        y: 4 + Math.floor(inTray / 3) * STEP,
      };
    }
    case "largest":
      return { x: 1.5 + own * STEP, y: isSarah ? 7.2 : 2.2 };
  }
}

/** The shared records themselves: one plain row, in no one's order. */
export const recordPlace = (index: number) => ({ x: 1.9 + index * 1.72, y: 7.2 });
