import type { Order, Simulation, Tray } from "@myside/contracts";
import { DEMO_CLOCK, fullTraysPreview, saferTraysView } from "@myside/contracts/fixtures";
import { EyeOff, ShieldAlert, ShieldCheck, Eye } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { Coverage } from "@/components/coverage";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/i18n/i18n";
import { Photo } from "./photo";
import { useWords } from "./words";
import "./light.css";

const STEPS = ["today", "asked", "safer"] as const;
type Step = (typeof STEPS)[number];

/** The three panes of the window in the photograph, in its own units, and how many items stand side by side in each. */
const PANES = [
  { x: 627, y: 24, width: 428, height: 125, columns: 6 },
  { x: 778, y: 196, width: 274, height: 282, columns: 3 },
  { x: 625, y: 195, width: 123, height: 280, columns: 2 },
] as const;

/** What the product's own rules say about each version. These are its shared example results. */
const RESULTS: Record<Step, { trays: readonly Tray[]; simulation: Simulation }> = {
  today: { trays: traysOf(saferTraysView), simulation: saferTraysView.simulation },
  asked: {
    trays: traysOf(fullTraysPreview.requested),
    simulation: fullTraysPreview.requested.simulation,
  },
  safer: { trays: traysOf(saferTraysView), simulation: saferTraysView.simulation },
};
function traysOf({ data }: typeof saferTraysView): readonly Tray[] {
  return data.source === "trays" ? data.trays : [];
}

const units = (value: number) => `calc(${String(value)} * var(--u))`;

/** Every box is a pane of the window. A view that hides one puts out its light, and what stands in it is gone. */
export function Light() {
  const { t, formatNumber } = useI18n();
  const all = useWords();
  const words = all.light;
  const name = useId();
  const [step, setStep] = useState<Step>("asked");
  const [isTouched, setIsTouched] = useState(false);
  const { trays, simulation } = RESULTS[step];
  const lit = new Set(trays.map(({ number }) => number));
  const Icon = { today: Eye, asked: ShieldAlert, safer: ShieldCheck }[step];

  return (
    <section
      id="safety"
      data-chapter
      data-tone="night"
      aria-labelledby="safety-title"
      className="light-room dark"
      data-clock={DEMO_CLOCK}
    >
      <figure className="light-scene" data-untouched={!isTouched}>
        <div className="light-photo grain">
          <Photo name="window" width={1920} height={1080} sizes="max(150vw, 1100px)" />
        </div>
        <ul>
          {RESULTS.today.trays.map(({ number, portions }, index) => {
            const { x, y, width, height, columns } = PANES[index] ?? PANES[0];
            const isDark = !lit.has(number);
            return (
              <li
                key={number}
                className="pane"
                data-dark={isDark}
                style={{
                  insetInlineStart: units(x),
                  top: units(y),
                  width: units(width),
                  height: units(height),
                }}
              >
                <p>
                  {isDark && <EyeOff aria-hidden />}
                  <strong>
                    {isDark ? words.outOfSight : words.batch(formatNumber(number))}
                    <span className="sr-only">. </span>
                  </strong>{" "}
                  {portions.map((portion) => (
                    <Portion key={portion.orderId} {...portion} />
                  ))}
                </p>
                <span
                  aria-hidden
                  className="pane-items"
                  style={{ "--columns": columns } as CSSProperties}
                >
                  {portions.flatMap(({ customer, quantity }) =>
                    Array.from({ length: quantity }, (_, one) => (
                      <i key={`${customer}-${String(one)}`}>{customer.slice(0, 1)}</i>
                    )),
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        <figcaption className="light-verdict" aria-live="polite" data-step={step}>
          <Icon aria-hidden />
          <span>
            <strong>
              {step === "today"
                ? words.today.title
                : step === "asked"
                  ? t.proposal.blockedTitle
                  : t.proposal.saferTitle}
            </strong>
            <Coverage simulation={simulation} />
          </span>
        </figcaption>
      </figure>

      <div className="light-words">
        <h2 id="safety-title" className="t-title">
          {words.title}
        </h2>
        <p className="t-lead">{words.intro}</p>
        <fieldset>
          <legend className="sr-only">{words.steps}</legend>
          {STEPS.map((one) => (
            <label key={one}>
              <input
                type="radio"
                name={name}
                className="sr-only"
                checked={one === step}
                onChange={() => {
                  setIsTouched(true);
                  setStep(one);
                }}
              />
              <span className="t-statement">{words[one].name}</span>
              <span className="light-step">
                <span>
                  <strong>{words[one].title}</strong> {words[one].text}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      </div>

      <div className="light-rule">
        <p className="t-statement">{words.rule}</p>
        <p>
          <Badge>{all.example}</Badge> {words.caption}
        </p>
      </div>
    </section>
  );
}

/** Whose items these are. How many there are is drawn, so the number is only said. */
function Portion({
  customer,
  quantity,
  pickupTime,
}: Pick<Order, "customer" | "quantity" | "pickupTime">) {
  const { formatNumber, formatClockTime } = useI18n();
  // In a narrow pane the line breaks after the name, not within the time.
  const time = formatClockTime(pickupTime).replace(/\s/, "\u00a0");
  return (
    <span>
      {useWords().light.forCustomer(customer, time)}
      <span className="sr-only">: {formatNumber(quantity)}</span>
    </span>
  );
}
