import type { ComponentType } from "react";
import { CardsBlock } from "./blocks/cards-block";
import { TableBlock } from "./blocks/table-block";
import type { BlockProps } from "./blocks/block-props";

interface RegistryEntry {
  Block: ComponentType<BlockProps>;
  /** How a person would name it, used in "Showing …". */
  description: string;
}

/** The only components a configuration can select. */
export const registry = {
  table: { Block: TableBlock, description: "a table" },
  cards: { Block: CardsBlock, description: "cards" },
} satisfies Record<string, RegistryEntry>;

export type ComponentName = keyof typeof registry;

/** Uses own keys only, so names such as "constructor" are not accepted. */
export function isComponentName(name: string): name is ComponentName {
  return Object.hasOwn(registry, name);
}
