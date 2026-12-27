import {
  bakeryOrders,
  DEMO_CLOCK,
  fullTraysPreview,
  genericTasks,
  saferTraysView,
} from "@myside/contracts/fixtures";
import { Check, Eye, ShieldAlert, ShieldCheck } from "lucide-react";
import { useId, useState } from "react";
import { presentOriginal, presentView } from "@/adapters/assessed-view";
import { ordersToDataset } from "@/adapters/orders";
import { tasksToDataset } from "@/adapters/tasks";
import { Coverage } from "@/components/coverage";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { DataView } from "@/features/renderer/data-view";
import type { RenderPlan } from "@/features/renderer/render-plan";
import { resolvePlan } from "@/features/renderer/render-plan";
import { useI18n } from "@/i18n/i18n";
import { withViewTransition } from "@/lib/view-transition";

const STEPS = ["today", "asked", "safer"] as const;
type Step = (typeof STEPS)[number];

/**
 * The bakery scenario, told with the product's own renderer and the shared example records. Nothing is
 * calculated here: every result is a written example, and it is labelled as one.
 */
export function RiskStory() {
  const i18n = useI18n();
  const { t, formatNumber, formatClockTime } = i18n;
  const [step, setStep] = useState<Step>("asked");
  // The choice shows at once, while the records are still moving to where it puts them.
  const [picked, setPicked] = useState(step);
  const name = useId();

  const all = saferTraysView.simulation;
  const shown = {
    today: presentOriginal(ordersToDataset(bakeryOrders, DEMO_CLOCK, i18n), i18n),
    asked: presentView(fullTraysPreview.requested, DEMO_CLOCK, i18n),
    safer: presentView(saferTraysView, DEMO_CLOCK, i18n),
  }[step];
  const simulation = shown.simulation ?? all;
  const [hidden] = simulation.hidden;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,9fr)] lg:gap-14">
      <fieldset className="flex flex-col">
        <legend className="sr-only">{t.landing.story.steps}</legend>
        {STEPS.map((value) => (
          <label
            key={value}
            className="group flex cursor-pointer gap-4 border-t py-5 text-muted-foreground transition-colors last:border-b hover:text-foreground has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring"
          >
            <input
              type="radio"
              name={name}
              checked={value === picked}
              onChange={() => {
                setPicked(value);
                withViewTransition(() => setStep(value));
              }}
              className="mt-2 size-4 shrink-0 accent-primary outline-none"
            />
            <span className="flex flex-col gap-1">
              <span className="text-xl font-semibold">{t.landing.story[value].title}</span>
              <span>{t.landing.story[value].text}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <figure className="come-forward flex flex-col gap-3">
        <div className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-raised">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-proposed p-4 sm:px-5">
            <p className="font-semibold first-letter:uppercase">{shown.title}</p>
            <Coverage simulation={simulation} />
          </div>
          <div aria-live="polite" className="p-4 pb-0 sm:p-5 sm:pb-0">
            {hidden ? (
              <Notice tone="urgent" icon={ShieldAlert} title={t.proposal.blockedTitle}>
                <p>
                  {t.proposal.outOfSight(
                    t.units.cookies(hidden.quantity, formatNumber),
                    hidden.customer,
                    formatClockTime(hidden.pickupTime),
                  )}
                </p>
              </Notice>
            ) : step === "safer" ? (
              <Notice tone="safe" icon={ShieldCheck} title={t.proposal.saferTitle}>
                <p>{t.proposal.ordersUnchanged}</p>
              </Notice>
            ) : (
              <Notice icon={Eye} title={t.landing.story.todayNotice} />
            )}
          </div>
          <div className="@container">
            <DataView dataset={shown.dataset} resolved={shown.resolved} />
          </div>
        </div>
        <figcaption className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <Badge>{t.landing.example}</Badge>
          {t.landing.story.caption}
        </figcaption>
      </figure>
    </div>
  );
}

const PLANS: Record<"table" | "cards", RenderPlan> = {
  table: { component: "table", fields: ["priority"] },
  cards: {
    component: "cards",
    fields: ["priority"],
    sort: { field: "priority", direction: "asc" },
  },
};

/** The same renderer with different records, to show that the bakery is only one example. */
export function TasksExample() {
  const i18n = useI18n();
  const { t } = i18n;
  const [layout, setLayout] = useState<"table" | "cards">("cards");
  const dataset = tasksToDataset(genericTasks, i18n);
  return (
    <figure className="come-forward flex flex-col gap-3">
      <div className="@container overflow-hidden rounded-xl border bg-card text-card-foreground shadow-raised">
        <div role="group" aria-label={t.landing.tasks.label} className="flex gap-1 border-b p-2">
          {(["table", "cards"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === layout}
              onClick={() => withViewTransition(() => setLayout(value))}
              className="focus-ring flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground lg:min-h-9"
            >
              {value === layout && <Check aria-hidden className="size-4" />}
              {t.landing.tasks[value]}
            </button>
          ))}
        </div>
        <DataView dataset={dataset} resolved={resolvePlan(PLANS[layout], dataset)} />
      </div>
      <figcaption className="text-sm text-muted-foreground">
        <Badge>{t.landing.example}</Badge>
      </figcaption>
    </figure>
  );
}
