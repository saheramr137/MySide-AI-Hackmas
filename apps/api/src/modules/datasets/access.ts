import { assertUsable, DatasetError, type Cell, type Dataset } from "./dataset.js";
import type { Interpretation } from "./read.js";

/*
 * Who may use what. Everything is refused unless a grant allows it, and what is not allowed is taken out here,
 * before anything is read, described or calculated. Later steps cannot reveal what they never receive.
 */

/** From the session, never from a request or a model. */
export interface Person {
  tenantId: string;
  userId: string;
  roles: readonly string[];
}

/**
 * `read` allows every use. `totalsBy` allows only sums, averages and counts over enough records: of all of
 * them, or for each value of the one field that it names. One fixed division, because the
 * differences between several could give away a single value.
 */
export type FieldAccess = "read" | { totalsBy: string | null };

/** Compares the stored cell exactly. The field itself can stay hidden from the person. */
export type RowRule =
  { field: string; isOneOf: readonly Exclude<Cell, null>[] } | { field: string; isUserId: true };

export interface Grant {
  to: { userId: string } | { role: string };
  /** A field that is not named here is not available. */
  fields: Readonly<Record<string, FieldAccess>>;
  /** All the rules must hold. */
  rows: "all" | readonly RowRule[];
}

/**
 * What a field may hold. Values of `public` fields can go to the provider of the model. Those of `internal` ones, such as
 * areas or clients, and `personal` ones stay on the server.
 */
export type FieldClass = "public" | "internal" | "personal";

/** Written by people who manage the data. */
export interface Policy {
  tenantId: string;
  datasetId: string;
  grants: readonly Grant[];
  /** How many values a total needs where only totals are allowed. */
  minGroupSize?: number;
  /** Gives nobody access. A field that is not named here counts as `personal`. */
  fieldClasses?: Readonly<Record<string, FieldClass>>;
}

export interface AuthorizedField {
  name: string;
  access: FieldAccess;
  cells: readonly Cell[];
  interpretation?: Interpretation | undefined;
}

declare const isAuthorized: unique symbol;

/** Only `authorize` makes one, so code that takes it cannot be given anything unfiltered by mistake. */
export interface AuthorizedData {
  id: string;
  version: number;
  rowCount: number;
  minGroupSize: number;
  fields: readonly AuthorizedField[];
  readonly [isAuthorized]: true;
}

const DEFAULT_MIN_GROUP = 5;
const LOWEST_MIN_GROUP = 3;

/** Always the same answer, so that nobody learns whether a dataset exists or what its rules are. */
const notAvailable = () =>
  new DatasetError("not_available", "This dataset is not available to this person.");

export function authorize(dataset: Dataset, policy: Policy, person: Person): AuthorizedData {
  const { tenantId, id, version, columns, rows, interpretations = {} } = dataset;
  if (
    tenantId === "" ||
    person.tenantId !== tenantId ||
    policy.tenantId !== tenantId ||
    policy.datasetId !== id
  ) {
    throw notAvailable();
  }
  const grants = policy.grants.filter(({ to }) =>
    "userId" in to ? to.userId === person.userId : person.roles.includes(to.role),
  );
  // Two grants together could join fields of one with rows of the other, which nobody has decided.
  const [grant] = grants;
  if (!grant || grants.length > 1) throw notAvailable();

  const rules = grant.rows === "all" ? [] : grant.rows;
  if (grant.rows !== "all" && rules.length === 0) throw notAvailable();
  // A rule about a column that is gone cannot be checked, so nothing is shown.
  if (rules.some(({ field }) => !columns.includes(field))) throw notAvailable();
  assertUsable(dataset);

  const checks = rules.map((rule) => ({ rule, index: columns.indexOf(rule.field) }));
  const visible = rows.filter((row) =>
    checks.every(({ rule, index }) => {
      const cell = row[index] ?? null;
      return "isUserId" in rule
        ? cell === person.userId
        : cell !== null && rule.isOneOf.includes(cell);
    }),
  );
  const accessTo = (name: string) =>
    Object.hasOwn(grant.fields, name) ? grant.fields[name] : undefined;
  const fields = columns.flatMap((name, index): AuthorizedField[] => {
    const access = accessTo(name);
    if (!access) return [];
    return [
      {
        name,
        // Dividing by a field that the person cannot read would show its values.
        access:
          access === "read" ||
          access.totalsBy === null ||
          (columns.includes(access.totalsBy) && accessTo(access.totalsBy) === "read")
            ? access
            : { totalsBy: null },
        cells: visible.map((row) => row[index] ?? null),
        interpretation: Object.hasOwn(interpretations, name) ? interpretations[name] : undefined,
      },
    ];
  });
  if (fields.length === 0) throw notAvailable();
  return {
    id,
    version,
    rowCount: visible.length,
    minGroupSize: Math.max(LOWEST_MIN_GROUP, policy.minGroupSize ?? DEFAULT_MIN_GROUP),
    fields,
  } as unknown as AuthorizedData;
}
