/** What the renderer can display. Adapters produce it; nothing in the renderer knows the domain. */

export type FieldValue =
  | { kind: "text"; text: string }
  /** `rank` orders values when sorting; "attention" adds an icon and color to the label. */
  | { kind: "status"; label: string; rank: number; tone: "neutral" | "attention" }
  /** 24-hour "HH:MM", formatted for the reader's locale. */
  | { kind: "time"; value: string }
  /** Sorts by what is left. */
  | { kind: "progress"; done: number; total: number };

export interface FieldDefinition {
  key: string;
  label: string;
  /** Completes a sentence, e.g. "cards, urgent first". */
  sortLabels: { asc: string; desc: string };
}

export interface DataRecord {
  id: string;
  title: string;
  /** Draws the eye to the whole record, not only to one field. */
  emphasized: boolean;
  values: Readonly<Record<string, FieldValue>>;
}

export interface Dataset {
  id: string;
  label: string;
  /** Names what a record's title is, e.g. "Customer". */
  titleLabel: string;
  emptyMessage: string;
  fields: readonly FieldDefinition[];
  records: readonly DataRecord[];
}
