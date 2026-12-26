import type { Layout } from "@myside/contracts";
import type { ComponentType } from "react";
import { CardsBlock } from "./blocks/cards-block";
import { TableBlock } from "./blocks/table-block";
import type { BlockProps } from "./blocks/block-props";

/** The only components a view can select: one for each layout in the contract, and no others. */
export const registry = {
  table: { Block: TableBlock },
  cards: { Block: CardsBlock },
} satisfies Record<Layout, { Block: ComponentType<BlockProps> }>;

export type ComponentName = keyof typeof registry;

/** Uses own keys only, so names such as "constructor" are not accepted. */
export function isComponentName(name: string): name is ComponentName {
  return Object.hasOwn(registry, name);
}
