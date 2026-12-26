import type { ComponentType } from "react";
import type { Messages } from "@/i18n/en";
import { CardsBlock } from "./blocks/cards-block";
import { TableBlock } from "./blocks/table-block";
import type { BlockProps } from "./blocks/block-props";

/** The only components a configuration can select. Each is named in `view.components` of every language. */
export const registry = {
  table: { Block: TableBlock },
  cards: { Block: CardsBlock },
} satisfies Record<keyof Messages["view"]["components"], { Block: ComponentType<BlockProps> }>;

export type ComponentName = keyof typeof registry;

/** Uses own keys only, so names such as "constructor" are not accepted. */
export function isComponentName(name: string): name is ComponentName {
  return Object.hasOwn(registry, name);
}
