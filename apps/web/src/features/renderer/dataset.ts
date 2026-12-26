/** What the renderer can display. Adapters produce it; nothing in the renderer knows the domain. */

export type Tone = "neutral" | "attention";

export type FieldValue =
  | { kind: "text"; text: string }
  /** `rank` orders values when sorting; "attention" adds an icon and color to the label. */
  | { kind: "status"; label: string; rank: number; tone: Tone }
  /** 24-hour "HH:MM", formatted for the reader's locale. `minutesLeft` adds how soon it is. */
  | { kind: "time"; value: string; minutesLeft?: number; tone?: Tone }
  /** Sorts by what is left. */
  | { kind: "progress"; done: number; total: number }
  /** A container's places and what fills them. Sorts by what is free. */
  | { kind: "slots"; capacity: number; groups: readonly SlotGroup[] };

export interface SlotGroup {
  label: string;
  count: number;
  /** The same group keeps the same series, and so the same color, in every record. From 0. */
  series: number;
}

export interface FieldDefinition {
  key: string;
  label: string;
  /** Completes a sentence, e.g. "cards, urgent first". Omit when the field cannot be sorted by. */
  sortLabels?: { asc: string; desc: string };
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
  /** What the current view leaves out. Shown after the records and marked as hidden. */
  omitted?: readonly DataRecord[];
}
