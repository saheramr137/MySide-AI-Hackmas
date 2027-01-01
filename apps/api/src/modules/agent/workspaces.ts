import { minutesUntil, type Preferences, type ViewSpec, type WorkspaceId } from "@myside/contracts";
import type { Situation } from "../views/assess.js";
import { orderName } from "./model-names.js";
import {
  askedFor,
  asksFullnessFirst,
  asksUrgentFirst,
  capacitiesIn,
  durationsIn,
  mayChangeCapacity,
  mentionsCapacity,
  mentionsTimeOfDay,
  mentionsUrgency,
  ruledOutCapacitiesIn,
  soleNumberIn,
  type Capacities,
  type Duration,
} from "./wording.js";

/** What a view may be based on. */
export interface Sources {
  situation: Situation;
  /** The person's own words. */
  request: string;
  /** The earlier request and the question that `request` answers. */
  followUp?: { request: string; question: string };
  currentView: ViewSpec | null;
}

/** Tells the model what is wrong with a call and how to correct it. */
export interface Rejection {
  /** A short code, for traces. */
  error: string;
  message: string;
}

/** A reading that is unusual but possible. The model may confirm it by repeating the call. */
export interface Doubt {
  confirm: string;
  message: string;
}

/** Everything the agent has to know about one kind of work. The agent itself knows none of it. */
interface Workspace {
  /** Explains the views of this workspace to the model. */
  guide: string;
  /** Known without looking at any record. */
  facts: (sources: Sources) => Record<string, unknown>;
  /**
   * The records in numbers. Names, titles and IDs are left out: a view cannot use them, they are
   * personal, and text written by other people could try to instruct the model.
   */
  summarize: (situation: Situation) => unknown;
  /** Refuses a view that relies on a value nobody has given. */
  findInvented: (view: ViewSpec, sources: Sources) => Rejection | null;
  /** Refuses or doubts a view as the reading of the request, if it differs from the person's words. */
  findMisread: (view: ViewSpec, sources: Sources) => Rejection | Doubt | null;
  /** Refuses a revision that drops a condition of the request, beyond what removes a risk. */
  findLost: (requested: ViewSpec, revised: ViewSpec, situation: Situation) => Rejection | null;
  /** Refuses a question that the person or the view in use has already answered. */
  findAnswered: (question: string, sources: Sources) => Rejection | null;
  /** The confirmed settings that can be changed in words here. */
  settings: readonly (keyof Preferences)[];
  /** Refuses to suggest a setting that nobody has stated. */
  findInventedSetting: (settings: Partial<Preferences>, sources: Sources) => Rejection | null;
}

export const WORKSPACES: Record<WorkspaceId, Workspace> = {
  tasks: {
    guide: `The records are tasks with a priority, urgent or normal.
The only detail is "priority": "fields" is ["priority"] to show it and [] to show just the names.
"sort" says what comes first: "urgent_first" or "urgent_last". Without it the tasks keep their own order:
showing the field "priority" does not put urgent tasks first.
A view of tasks always shows every task: hiding the priority is possible, hiding some of the tasks is not.`,
    facts: () => ({}),
    summarize: ({ tasks }) => ({
      tasks: tasks.length,
      urgent: tasks.filter((task) => task.priority === "urgent").length,
    }),
    findInvented: () => null,
    findMisread: ({ sort }, { request, followUp }) =>
      asksUrgentFirst(request, followUp?.request) &&
      !(sort?.field === "priority" && sort.direction === "asc")
        ? {
            error: "order_ignored",
            message:
              'The person wants urgent tasks first. Set "sort" to "urgent_first", and keep everything else.',
          }
        : null,
    findLost: () => null,
    findAnswered: () => null,
    settings: ["locale"],
    findInventedSetting: () => null,
  },
  orders: {
    guide: `The records are orders: each has a number of units to complete and the time when it is due.
What the units are is not recorded. Never assume a product, a trade or a kind of business, in a question either:
say units, orders and batches, or use the person's own words for them.
Source "orders" lists all orders; it cannot be filtered. Source "batches" groups the units still to complete
into batches, earliest due first; "capacity" is how many units fit in one batch.
People name a batch in the words of their work, such as a box, a pallet or what a machine holds at a time.
"sort" says what comes first: "earliest_due_first" or "latest_due_first"; for orders also "fewest_left_first"
or "most_left_first", by the units still to complete; for batches also "fullest_first" or "emptiest_first".
Words such as "first" or "on top" ask for an order, which hides nothing: "full batches first" is "fullest_first".
Visibility "full_batches_only" hides batches that are not full. With "keepDueWithinMinutes" it still
shows a batch holding an order due within that time or overdue: "never hide anything due within the hour"
is 60. This concerns what is shown, not how long the work takes.
A view of batches needs a capacity: one that the person states, or else confirmedBatchCapacity, or else
the current view's. A duration, a time or a number of orders is never a
capacity. If there is none, ask how many fit. The records never hold a capacity: when the facts say that
it is unknown and the request needs batches, call ask_question first, not read_records.
statedCapacity and statedMinutes were found in the person's words. Use them unless the words clearly mean
something else, and do not ask for them again.
How long the work takes is not recorded, so nobody can tell from these records whether an order will be ready.`,
    facts: (sources) => {
      const { clock, ovenCapacity } = sources.situation;
      const [capacity, ...others] = statedCapacities(sources).certain;
      const isUnknown = knownCapacities(sources).length === 0;
      const [duration, ...more] = statedDurations(sources).filter((said) => said.aboutPickup);
      return {
        clock,
        confirmedBatchCapacity: ovenCapacity,
        ...(isUnknown && { capacity: "unknown, only the person can tell" }),
        ...(capacity !== undefined && others.length === 0 && { statedCapacity: capacity }),
        ...(duration?.minutes && more.length === 0 && { statedMinutes: duration.minutes }),
      };
    },
    summarize: ({ orders, clock }) => ({
      clock,
      openOrders: orders
        .filter((order) => order.completed < order.quantity)
        .map(({ quantity, completed, pickupTime }) => ({
          leftToComplete: quantity - completed,
          dueTime: pickupTime,
          minutesUntilDue: minutesUntil(pickupTime, clock),
        })),
    }),
    findInvented: (view, sources) => {
      if (view.source !== "trays") return null;
      if (knownCapacities(sources).includes(view.capacity)) return null;
      const { certain } = statedCapacities(sources);
      return certain.length > 0
        ? differentCapacity(certain)
        : {
            error: "capacity_not_stated",
            message: `The person has not said that ${view.capacity} fit in one batch. Use a capacity they stated or a known one. If there is none, ask how many fit.`,
          };
    },
    findMisread: (view, sources) => {
      const { certain } = statedCapacities(sources);
      if (view.source === "trays" && certain.length > 0 && !certain.includes(view.capacity)) {
        return differentCapacity(certain);
      }
      const { currentView, request, followUp } = sources;
      // A preference or another known number is no reason to change the capacity in use.
      if (
        view.source === "trays" &&
        currentView?.source === "trays" &&
        view.capacity !== currentView.capacity &&
        !statedCapacities(sources).possible.includes(view.capacity) &&
        !mentionsCapacity([followUp?.request, request].join("\n"))
      ) {
        return {
          error: "capacity_unasked",
          message: `The person says nothing about the capacity. It stays at ${currentView.capacity}.`,
        };
      }
      const wanted = asksFullnessFirst(request, followUp?.request);
      if (
        view.source === "trays" &&
        wanted !== null &&
        !(view.sort?.field === "filled" && view.sort.direction === wanted)
      ) {
        const name = orderName({ field: "filled", direction: wanted });
        return {
          error: "order_ignored",
          message: `The person wants the ${wanted === "asc" ? "fullest" : "emptiest"} batches first. Set "sort" to "${name}", and keep everything else.`,
        };
      }
      return findMisreadTime(view, sources);
    },
    findLost: (requested, revised, { ovenCapacity }) => {
      if (requested.source !== "trays" || revised.source !== "trays") return null;
      const tooLarge = ovenCapacity !== null && requested.capacity > ovenCapacity;
      if (revised.capacity !== (tooLarge ? ovenCapacity : requested.capacity)) {
        return {
          error: "capacity_changed",
          message: tooLarge
            ? `Use the confirmed capacity of ${ovenCapacity}.`
            : `Keep the capacity of ${requested.capacity}: it is not what makes the view risky.`,
        };
      }
      if (revised.visibility.rule === "all") return null;
      return requested.visibility.rule === "all" ||
        (exceptionOf(revised) ?? 0) < (exceptionOf(requested) ?? 0)
        ? {
            error: "hides_more",
            message:
              "This would hide more than the person asked for. Keep their exception for what is due.",
          }
        : null;
    },
    findAnswered: (question, sources) => {
      if (askedFor(question) !== "capacity") return null;
      const [capacity, ...others] = statedCapacities(sources).certain;
      if (capacity !== undefined && others.length === 0) {
        return {
          error: "already_answered",
          message: `The person already said that the capacity is ${capacity}. Use it and call propose_view.`,
        };
      }
      const { currentView, request, followUp } = sources;
      const said = [followUp?.request, request].join("\n");
      return currentView?.source === "trays" && !mayChangeCapacity(said)
        ? {
            error: "already_known",
            message: `The view in use has a capacity of ${currentView.capacity}, and the person asks for no other. Keep it and call propose_view.`,
          }
        : null;
    },
    settings: ["ovenCapacity", "locale"],
    findInventedSetting: ({ ovenCapacity }, sources) =>
      typeof ovenCapacity === "number" && !statedCapacities(sources).possible.includes(ovenCapacity)
        ? {
            error: "capacity_not_stated",
            message: `The person has not said that ${ovenCapacity} fit in one batch. Ask how many fit.`,
          }
        : null,
  },
};

const differentCapacity = (stated: readonly number[]): Rejection => ({
  error: "capacity_differs",
  message: `The person said a capacity of ${stated.join(" or ")}. Use it.`,
});

/** The exception for what is due, in minutes, or null if the view has none. */
function exceptionOf(view: ViewSpec): number | null {
  return view.source === "trays" && view.visibility.rule === "full_trays_only"
    ? (view.visibility.keepPickupsWithinMinutes ?? null)
    : null;
}

const answersCapacity = ({ followUp }: Sources) =>
  followUp !== undefined && askedFor(followUp.question) === "capacity";

/** The latest words count: an answer or a correction replaces what was said before. */
function statedCapacities(sources: Sources): Capacities {
  const { request, followUp } = sources;
  const latest = capacitiesIn(request, { isAnswer: answersCapacity(sources) });
  if (latest.possible.length > 0 || !followUp) return latest;
  const { certain, possible } = capacitiesIn(followUp.request);
  const isLeft = isNotRuledOut(sources);
  return { certain: certain.filter(isLeft), possible: possible.filter(isLeft) };
}

/** What the person rules out cannot be used, wherever it comes from. Only a later capacity takes that back. */
function isNotRuledOut(sources: Sources): (capacity: number) => boolean {
  const { request, followUp } = sources;
  const answer = { isAnswer: answersCapacity(sources) };
  const { possible } = capacitiesIn(request, answer);
  const isRuledOut = ruledOutCapacitiesIn(request, answer);
  const wasRuledOut = ruledOutCapacitiesIn(followUp?.request ?? "");
  return (capacity) =>
    !isRuledOut(capacity) && (possible.includes(capacity) || !wasRuledOut(capacity));
}

/** Every capacity that a view may use. */
function knownCapacities(sources: Sources): number[] {
  const { situation, currentView } = sources;
  return [
    ...(situation.ovenCapacity === null ? [] : [situation.ovenCapacity]),
    ...(currentView?.source === "trays" ? [currentView.capacity] : []),
    ...statedCapacities(sources).possible,
  ].filter(isNotRuledOut(sources));
}

function statedDurations({ request, followUp }: Sources): Duration[] {
  const latest = durationsIn(request);
  if (latest.length > 0 || !followUp) return latest;
  const unit = askedFor(followUp.question);
  const answer = unit === "minutes" || unit === "hours" ? soleNumberIn(request) : null;
  return answer === null
    ? durationsIn(followUp.request)
    : [{ minutes: unit === "hours" ? answer * 60 : answer, aboutPickup: true }];
}

/** Compares the exception for what is due with the times that the person mentioned. */
function findMisreadTime(view: ViewSpec, sources: Sources): Rejection | Doubt | null {
  const { request, followUp, currentView } = sources;
  const minutes = exceptionOf(view);
  const durations = statedDurations(sources);

  if (minutes !== null) {
    if (durations.some((said) => said.minutes === null || said.minutes === minutes)) return null;
    if (durations.length > 0) {
      return {
        error: "minutes_differ",
        message: `The person said ${durations.map((said) => said.minutes).join(" or ")} minutes, not ${minutes}.`,
      };
    }
    const said = [followUp?.request, request].join("\n");
    const isKnown = currentView !== null && exceptionOf(currentView) === minutes;
    return isKnown || mentionsTimeOfDay(said) || mentionsUrgency(said)
      ? null
      : {
          error: "exception_not_stated",
          message:
            "The person did not ask for an exception for what is due. Leave it out of their request, even if that is risky; a safer version can follow.",
        };
  }

  const condition = durations.find((said) => said.aboutPickup);
  const isFullTrays = view.source === "trays" && view.visibility.rule === "full_trays_only";
  if (condition && (isFullTrays || view.source === "orders")) {
    return {
      error: "time_ignored",
      message: isFullTrays
        ? `The person set a time limit${condition.minutes ? ` of ${condition.minutes} minutes` : ""}. Set keepDueWithinMinutes to it.`
        : "Orders cannot be filtered by time. Use batches if that answers the request; otherwise ask or decline.",
    };
  }
  return durations.length > 0
    ? {
        confirm: "time_unused",
        message:
          "The person mentions a duration that this view does not use. If it is a condition, include it, or decline if that is impossible. If it is not, repeat this call.",
      }
    : null;
}
