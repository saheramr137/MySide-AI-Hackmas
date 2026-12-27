/** The example in every arrangement: fourteen cookies, four for Sarah and ten for John. */
export const PIECES = Array.from({ length: 14 }, (_, index) => ({
  id: index,
  owner: index < 4 ? ("sarah" as const) : ("john" as const),
}));

export const WORLDS = ["pickup", "trays", "largest"] as const;
export type World = (typeof WORLDS)[number];

/** Distance between neighbours, in the stage's own unit. A layer is 27 wide and 12 high. */
const STEP = 2.4;

/**
 * Where a piece rests in a world, measured from the world's inline start and top. Pieces float, so on
 * screen they stand about one unit higher than this: captions need that much clear space below them.
 */
export function placeOf(world: World, index: number): { x: number; y: number } {
  const isSarah = index < 4;
  const own = isSarah ? index : index - 4;
  switch (world) {
    case "pickup": {
      const columns = isSarah ? 2 : 5;
      const start = isSarah ? 1.5 : 13;
      return { x: start + (own % columns) * STEP, y: 5 + Math.floor(own / columns) * STEP };
    }
    case "trays": {
      const inTray = index % 6;
      return {
        x: 1.7 + Math.floor(index / 6) * 8.4 + (inTray % 3) * STEP,
        y: 5 + Math.floor(inTray / 3) * STEP,
      };
    }
    case "largest":
      return { x: 1.5 + own * STEP, y: isSarah ? 9 : 3.4 };
  }
}

/** Where a world's captions stand, one above each group of pieces. */
export const CAPTIONS: Record<World, readonly { x: number; y: number }[]> = {
  pickup: [
    { x: 1.6, y: 1.9 },
    { x: 13.1, y: 1.9 },
  ],
  trays: [
    { x: 1.9, y: 1.9 },
    { x: 10.3, y: 1.9 },
    { x: 18.7, y: 1.9 },
  ],
  largest: [
    { x: 1.6, y: 0.6 },
    { x: 1.6, y: 6.2 },
  ],
};

/** The shared records themselves: one plain row, in no one's order. */
export const recordPlace = (index: number) => ({ x: 1.9 + index * 1.72, y: 7.8 });

/** The chapters of "One source": the shared list, two people's interfaces of it, and the list again. */
export const CHAPTERS = ["source", "owner", "baker", "kept"] as const;
export type Chapter = (typeof CHAPTERS)[number];

interface Spot {
  x: number;
  y: number;
  /** Radius. */
  r: number;
}

/** Where a record lives in the shared source, in the units of the 100 by 92 drawing. */
export const homeOf = (index: number): Spot => ({ x: 14 + index * 5.54, y: 81, r: 1.7 });

/** Trays hold six, in rows of three. */
export const traySlot = (index: number): Spot => ({
  x: 10.4 + Math.floor(index / 6) * 31 + (index % 3) * 8.6,
  y: 34 + Math.floor((index % 6) / 3) * 9.4,
  r: 3.7,
});

/** Where a record is drawn in a chapter. In the last one it has never left the source. */
export function spotOf(chapter: Chapter, index: number): Spot {
  const isSarah = index < 4;
  const own = isSarah ? index : index - 4;
  switch (chapter) {
    case "source":
      return { x: 51 + own * 4.6, y: isSarah ? 32 : 54, r: 1.9 };
    case "owner":
      return {
        x: (isSarah ? 11 : 54) + (own % 5) * 7.7,
        y: 39 + Math.floor(own / 5) * 8,
        r: 3.2,
      };
    case "baker":
      return traySlot(index);
    case "kept":
      return { ...homeOf(index), r: 2.3 };
  }
}
