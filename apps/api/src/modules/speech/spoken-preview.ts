import {
  PersonalPreviewResponseSchema,
  URGENT_PICKUP_MINUTES,
  type AssessedView,
  type Risk,
  type ViewSpec,
} from "@myside/contracts";
import {
  spokenOutcome,
  spokenRefusal,
  textOnly,
  type Finding,
  type Noun,
  type Spoken,
  type TestedChange,
} from "./spoken-outcome.js";
import type { SpokenLocale } from "./voices.js";

/*
 * Says the answer of POST /api/agent/preview. This is the only file that knows the workspaces of today: a new one adds its words and
 * fields here, or brings its own `Outcome`.
 */

/** The words for each unit of the contract. A new unit does not compile without them. */
const UNITS: Readonly<Record<AssessedView["simulation"]["unit"], Noun>> = {
  tasks: {
    en: { one: "task", many: "tasks" },
    "ar-EG": { one: "مهمة واحدة", two: "مهمتين", few: "مهام", many: "مهمة" },
  },
  // The contract's older name for a unit of an order, whatever is ordered.
  cookies: {
    en: { one: "unit", many: "units" },
    "ar-EG": { one: "وحدة واحدة", two: "وحدتين", few: "وحدات", many: "وحدة" },
  },
};
const ORDERS: Noun = {
  en: { one: "order", many: "orders" },
  "ar-EG": { one: "طلب واحد", two: "طلبين", few: "طلبات", many: "طلب" },
};

/** What the numbers of each source are made from. */
const FIELDS: Readonly<Record<ViewSpec["source"], readonly string[]>> = {
  tasks: ["tasks.id"],
  orders: ["orders.quantity", "orders.completed"],
  trays: ["orders.quantity", "orders.completed"],
};

/** Only counts and warnings are said: no title, customer or time, and no preference. */
export function spokenPreview(response: unknown, locale: SpokenLocale): Spoken {
  const parsed = PersonalPreviewResponseSchema.safeParse(response);
  if (!parsed.success) return textOnly("invalid_result");
  const preview = parsed.data;
  switch (preview.status) {
    case "question":
      return textOnly("model_text");
    case "memory":
      return textOnly("private");
    case "failure":
      return spokenRefusal(preview.reason, locale);
    case "success":
    case "warning": {
      const { requested, temporary = false, withoutModel = false } = preview;
      const alternative = preview.status === "warning" ? preview.alternative : null;
      return spokenOutcome(
        {
          requested: changeOf(requested),
          alternative: alternative && changeOf(alternative),
          isTemporary: temporary,
          withoutModel,
          fields: [requested, ...(alternative ? [alternative] : [])].flatMap(fieldsOf),
        },
        locale,
      );
    }
  }
}

const changeOf = ({ simulation, risks }: AssessedView): TestedChange => ({
  unit: UNITS[simulation.unit],
  total: simulation.total,
  shown: simulation.shown,
  findings: risks.map(findingOf),
});

function findingOf(risk: Risk): Finding {
  const isBlocking = risk.severity === "blocking";
  if (risk.kind === "exceeds_oven_capacity") return { kind: "over_confirmed_limit", isBlocking };
  return {
    kind: "hides_due_work",
    withinMinutes: risk.kind === "hides_urgent_orders" ? URGENT_PICKUP_MINUTES : null,
    count: risk.orderIds.length,
    of: ORDERS,
    isBlocking,
  };
}

const fieldsOf = ({ view, risks }: AssessedView): string[] => [
  ...FIELDS[view.source],
  ...risks.flatMap(({ kind }) =>
    kind === "exceeds_oven_capacity" ? ["preferences.ovenCapacity"] : ["orders.pickupTime"],
  ),
];
