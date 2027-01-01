import type { Role } from "@/i18n/landing";

/*
 * Where things are in the opening picture, in its own units: it is 2324 wide and 1577 high. The lights are cut from the
 * same picture. Each lies in a tile of `queue-lights.webp`, which holds 0.6454 pixels for every unit.
 */
export const SCENE = { width: 2324, height: 1577 };
const PER_UNIT = 0.6454;
const SHEET = { width: 1010 / PER_UNIT, height: 836 / PER_UNIT };

interface Light {
  /** The place that it covers. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Its tile. */
  tile: readonly [number, number];
}

interface Shadow extends Light {
  /** The middle of the name, how far it is turned, and the size of its letters. */
  name: { x: number; y: number; angle: number; size: number };
}

/** From the far end of the line to the reader, which is the way the light goes once when the page opens. */
export const SHADOWS: Record<Role, Shadow> = {
  owner: {
    ...{ x: 1953, y: 513, width: 371, height: 358, tile: [696, 432] },
    name: { x: 2150, y: 721, angle: 42, size: 30 },
  },
  manager: {
    ...{ x: 1814, y: 545, width: 362, height: 367, tile: [0, 432] },
    name: { x: 2007, y: 741, angle: 45, size: 23 },
  },
  operations: {
    ...{ x: 1648, y: 716, width: 358, height: 358, tile: [461, 432] },
    name: { x: 1830, y: 907, angle: 44.3, size: 27 },
  },
  property: {
    ...{ x: 1377, y: 286, width: 273, height: 253, tile: [0, 673] },
    name: { x: 1546, y: 452, angle: 44, size: 25 },
  },
  marketer: {
    ...{ x: 1217, y: 906, width: 340, height: 362, tile: [238, 432] },
    name: { x: 1428, y: 1134, angle: 47.2, size: 23 },
  },
  developer: {
    ...{ x: 1094, y: 925, width: 347, height: 417, tile: [287, 0] },
    name: { x: 1303, y: 1172, angle: 50.1, size: 24 },
  },
  accountant: {
    ...{ x: 1006, y: 980, width: 328, height: 411, tile: [515, 0] },
    name: { x: 1180, y: 1202, angle: 50.6, size: 27 },
  },
  recruiter: {
    ...{ x: 915, y: 1016, width: 327, height: 392, tile: [731, 0] },
    name: { x: 1138, y: 1276, angle: 51.2, size: 26 },
  },
};

export const YOU: Shadow = {
  ...{ x: 765, y: 837, width: 439, height: 663, tile: [0, 0] },
  name: { x: 1001, y: 1264, angle: 50.6, size: 47 },
};

const units = (value: number) => `calc(${String(Math.round(value * 100) / 100)} * var(--u))`;

export function lightStyle({ x, y, width, height, tile }: Light) {
  return {
    insetInlineStart: units(x),
    top: units(y),
    width: units(width),
    height: units(height),
    backgroundSize: `${units(SHEET.width)} ${units(SHEET.height)}`,
    backgroundPosition: tile.map((value) => units(-value / PER_UNIT)).join(" "),
  };
}

export function nameStyle({ name: { x, y, angle, size } }: Shadow) {
  return {
    insetInlineStart: units(x),
    top: units(y),
    fontSize: `max(0.75rem, ${units(size)})`,
    "--angle": `${String(angle)}deg`,
  } as React.CSSProperties;
}
