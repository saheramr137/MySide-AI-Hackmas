import type {
  AnswerText,
  DatasetAnswer,
  DatasetDisplay,
  DatasetFieldClass,
  DatasetFieldType,
  FocusContent,
  OpenedView,
  OpenReading,
  Phrase,
  PreferredDisplay,
} from "@myside/contracts";
import type { Statement } from "../focus/statement.js";

/*
 * What this module needs from the engine and agent of MS-D02-07 and the personal workspace of MS-D02-09, and nothing else of
 * them. The types have the same shape as theirs, and `engine-analysis.ts` connects them. A test may use a scripted one, but
 * no server may answer people with it.
 */

export type StoredCell = string | number | boolean | null;

/** What a person has confirmed about a column. */
export type Interpretation =
  | { type: "number"; decimal?: "point" | "comma"; adds?: boolean | undefined }
  | { type: "percent"; decimal?: "point" | "comma" }
  | { type: "money"; currency?: string; decimal?: "point" | "comma" }
  | { type: "text" }
  | { type: "date"; order: "day_first" | "month_first" };

export interface StoredDataset {
  id: string;
  tenantId: string;
  version: number;
  columns: readonly string[];
  rows: readonly (readonly StoredCell[])[];
  interpretations?: Readonly<Record<string, Interpretation>>;
}

export type FieldAccess = "read" | { totalsBy: string | null };
export type RowRule =
  | { field: string; isOneOf: readonly (string | number | boolean)[] }
  | { field: string; isUserId: true };

export interface DatasetPolicy {
  tenantId: string;
  datasetId: string;
  grants: readonly {
    to: { userId: string } | { role: string };
    fields: Readonly<Record<string, FieldAccess>>;
    rows: "all" | readonly RowRule[];
  }[];
  minGroupSize?: number;
  fieldClasses?: Readonly<Record<string, DatasetFieldClass>>;
}

/** From the session. */
export interface DatasetPerson {
  tenantId: string;
  userId: string;
  roles: readonly string[];
}

export interface DatasetAccess {
  dataset: StoredDataset;
  policy: DatasetPolicy;
  person: DatasetPerson;
}

export interface FieldDescription {
  name: string;
  type: DatasetFieldType;
  /** Set when calculations have to wait until somebody says how to read it. */
  unclear: readonly string[] | null;
  /** Everything that somebody can still settle, also what is assumed until then. */
  open: readonly OpenReading[];
  totalsOnly: { by: string | null } | null;
}

export interface Description {
  recordCount: number;
  fields: FieldDescription[];
}

/** The person's pick for a value that the code could not tell. */
export interface ChosenValue {
  field: string;
  said: string;
  value: string;
}

/** A question that was spoken, with the words that the service for speech was not sure of. */
export interface Heard {
  unsure: readonly string[];
}

export interface AnalysisContext {
  access: DatasetAccess;
  /** "2026-12-28" in `timeZone`, by the server's clock. */
  today: string;
  timeZone: string;
  heard?: Heard | undefined;
  earlier: readonly { from: "person" | "you"; text: string; heard?: Heard | undefined }[];
  /** Whatever came with the last answer. Only the analysis reads it, and checks it again. */
  previousPlan: unknown;
  chosen: readonly ChosenValue[];
  /** The question after that answer had none. */
  isLost?: boolean | undefined;
  /** What the person has confirmed about themselves. It says what they mean where they do not, and gives no access. */
  personal?: readonly FocusContent[] | undefined;
}

export interface Answered {
  answer: DatasetAnswer;
  displays: readonly DatasetDisplay[];
  /** Stays on the server. */
  plan: unknown;
  /** Left out where `tell` can still make it. */
  telling?: Telling | undefined;
  /** The same text asks how this is beside a target or a limit of their own. Only what is remembered of them can tell. */
  asksForTarget?: boolean | undefined;
}

/** What an answer says in words, and what somebody could ask next. */
export interface Telling {
  told: AnswerText;
  /** The plans stay on the server. */
  followUps: readonly { text: Phrase; plan: unknown }[];
}

export type Analysed = (
  | Answered
  | {
      kind: "question";
      question: string;
      choices: readonly string[];
      /** Values in it that the model does not know, and must not get with the next request. */
      hidden?: readonly string[] | undefined;
    }
  | { kind: "value_question"; field: string; said: string; choices: readonly string[] }
  | { kind: "declined"; reason: "not_available" | "not_supported" | "not_understood" }
  /** The person has spoken about themselves, and not asked about the data. */
  | { kind: "statement"; statement: Statement }
) & {
  /** Of the question. Arabic in Latin letters is Arabic. */
  language?: "en" | "ar" | undefined;
};

/** A question that follows from the columns alone, with its answer. */
export interface Suggestion extends Answered {
  id: string;
  question: Phrase;
  title: Phrase;
}

/** Everything that the page of a dataset shows at first, from one reading of its records. */
export interface Discovered {
  description: Description;
  questions: Suggestion[];
  overview: Suggestion[] | null;
  toConfirm: { field: string; type: DatasetFieldType; open: OpenReading[] }[];
}

type WithoutView<T> = T extends unknown ? Omit<T, "view"> : never;
export type ReopenedView = WithoutView<OpenedView>;

export interface DatasetAnalysis {
  /** Null if this person can use nothing of it, or if it cannot be read. */
  describe: (access: DatasetAccess) => Description | null;
  /** Null as for `describe`. */
  discover: (access: DatasetAccess) => Discovered | null;
  /** What to store for a kept answer. Null if this person cannot get the answer now, or not in this display. */
  keep: (
    access: DatasetAccess,
    plan: unknown,
    presentation: { title: string; display: PreferredDisplay },
  ) => object | null;
  /** Calculates an answer again from the server's own copy of its plan. Null if this person cannot get it any more. */
  repeat: (access: DatasetAccess, plan: unknown) => DatasetAnswer | null;
  /** The same with its plan, for a question that `tell` has offered. */
  follow: (access: DatasetAccess, plan: unknown) => Answered | null;
  /** Puts an answer into words. It never fails: at worst it says where the answer is. */
  tell: (
    access: DatasetAccess,
    answered: Answered,
    today: string,
    /** What the person has confirmed about themselves, so that what they can ask next begins with that. */
    personal?: readonly FocusContent[],
  ) => Telling;
  /** Calculates a kept view again. `stored` is not trusted either. */
  open: (access: DatasetAccess, stored: unknown) => ReopenedView;
  /** The same with its plan, so that a conversation can go on from it. Null if it gives no answer now. */
  resume: (access: DatasetAccess, stored: unknown) => Answered | null;
  /**
   * Answers a question in a person's own words. Left out on a server without a model.
   * Null if access has ended. Throws an `HttpError` if the provider fails.
   */
  ask?: (
    request: string,
    context: AnalysisContext,
    cancelled: AbortSignal,
  ) => Promise<Analysed | null>;
}
