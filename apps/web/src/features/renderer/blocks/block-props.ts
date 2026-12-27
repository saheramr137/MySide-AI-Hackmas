import type { ReactNode } from "react";
import type { DataRecord, Dataset, FieldDefinition } from "../dataset";

export interface BlockProps {
  dataset: Dataset;
  /** The fields to show, in order. */
  fields: readonly FieldDefinition[];
  /** The records to show, in order. */
  records: readonly DataRecord[];
  /** What can be done with a record. Supplied by the page, since the renderer knows no operations. */
  renderAction?: ((recordId: string) => ReactNode) | undefined;
}

/**
 * Gives a record the same transition name in every block, so it moves between them. IDs come from
 * data, so characters that are not valid in a CSS identifier are encoded.
 */
export function transitionName(dataset: Dataset, record: DataRecord): string {
  const safe = `${dataset.id}-${record.id}`.replace(
    /[^a-zA-Z0-9-]/g,
    (character) => `_${character.codePointAt(0)?.toString(16)}_`,
  );
  return `record-${safe}`;
}
