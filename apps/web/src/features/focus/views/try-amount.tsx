import { Check, Undo2 } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useId,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Button, Point } from "@/components/ui/button";
import { textField } from "@/components/ui/field";
import { useI18n } from "@/i18n/i18n";
import { amountTyped } from "../figures";
import { Failed } from "../known";

interface TryAmountProps {
  title: string;
  help: string;
  label: string;
  unit: string | null;
  saved: string;
  /** What is tried now. Null while nothing is. */
  value: string | null;
  /** As far as it makes sense to go, without what is tried now. */
  most: number;
  canBeZero?: boolean;
  /** Called a moment after the last change, so that not every step of a slider asks the server. */
  onTry: (amount: string | null) => void;
  saveLabel: string;
  onSave: (amount: string) => void;
  isSaving: boolean;
  hasFailed: boolean;
  /** What would come of it. */
  children?: ReactNode;
}

const PAUSE_MS = 220;
/** Steps that people would choose: 1, 2 or 5 and zeros. */
function stepOf(most: number): number {
  const rough = most / 100;
  const base = 10 ** Math.floor(Math.log10(rough > 0 ? rough : 1));
  const size = rough / base;
  return base * (size <= 1 ? 1 : size <= 2 ? 2 : size <= 5 ? 5 : 10);
}

/** An amount beyond the end of a scale makes room behind it as well. */
const roomFor = (end: number, amount: string | null) =>
  Number(amount ?? 0) > end ? Number(amount) * 2 : end;

/** Another amount, only to see what it would mean. It can be dragged, typed and taken back, and becomes the saved one only after a second yes. */
export function TryAmount(props: TryAmountProps) {
  const { title, help, label, unit, saved, value, most, canBeZero = false } = props;
  const { onTry, saveLabel, onSave, isSaving, hasFailed, children } = props;
  const { t, formatDecimal } = useI18n();
  const words = t.focus.goal;
  const id = useId();
  const [text, setText] = useState(value ?? saved);
  const [isAsking, setAsking] = useState(false);
  const amount = amountTyped(text, canBeZero);
  const isOther = amount !== null && Number(amount) !== Number(saved);
  /*
   * The scale stays as it is from the first step on. What is shown beside it changes with every amount, and a scale that grew along would carry the
   * amount away from under the hand that pulls it. Only what is typed, or asked for in words, can lie beyond its end.
   */
  const [held, setHeld] = useState<number | null>(null);
  const end = held ?? roomFor(most, value);
  const step = stepOf(end);
  const last = Math.max(end, step * 2);
  const wanted = isOther ? amount : null;
  const tell = useEffectEvent(() => {
    if (wanted !== value) onTry(wanted);
  });
  useEffect(() => {
    const soon = setTimeout(() => tell(), PAUSE_MS);
    return () => clearTimeout(soon);
  }, [wanted]);
  // What was asked for in words, or given up on the page, stands here as well.
  const [seen, setSeen] = useState({ value, saved });
  if (seen.value !== value || seen.saved !== saved) {
    setSeen({ value, saved });
    if (value !== wanted) setText(value ?? saved);
    // Another saved amount, or none that is tried, begins with a scale of its own.
    if (seen.saved !== saved) setHeld(null);
    else if (value !== wanted) setHeld(value === null ? null : roomFor(end, value));
  }
  const shown = (one: string) =>
    `\u2068${formatDecimal(one, unit !== null && unit !== "%")}${unit === "%" ? "%" : unit ? ` ${unit}` : ""}\u2069`;
  const change = (next: string) => {
    setAsking(false);
    setText(next);
    setHeld(roomFor(end, amountTyped(next, canBeZero)));
  };
  return (
    <div role="group" aria-labelledby={`${id}-title`} className="flex flex-col gap-3.5">
      <div>
        <h3 id={`${id}-title`} className="heading-section">
          {title}
        </h3>
        <p className="text-sm text-pretty text-muted-foreground">{help}</p>
      </div>
      <div className="flex items-center gap-3">
        <input
          type="range"
          aria-label={title}
          aria-valuetext={
            amount === null ? undefined : shown(amount).replace(/[\u2066-\u2069]/g, "")
          }
          min={canBeZero ? 0 : step}
          max={last}
          step={step}
          value={Number(amount ?? saved)}
          style={
            {
              "--slider-at": `${Math.min(100, (Number(amount ?? saved) / last) * 100)}%`,
            } as CSSProperties
          }
          className="slider focus-ring h-11 min-w-0 flex-1 cursor-pointer rounded-full"
          onChange={({ target }) => change(target.value)}
        />
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <div className="flex items-center gap-2">
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            value={text}
            aria-invalid={amount === null}
            className={`${textField} w-28! text-end tabular-nums`}
            onChange={({ target }) => change(target.value)}
          />
          {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
        </div>
      </div>
      {amount === null && <p className="text-sm text-destructive">{t.focus.guided.needsAmount}</p>}
      <div aria-live="polite" className="empty:hidden">
        {isOther && children}
      </div>
      {isOther &&
        (isAsking ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-subtle p-3">
            <p className="min-w-0 flex-1 basis-48 font-medium">{words.sure(shown(amount))}</p>
            <Button disabled={isSaving} onClick={() => onSave(amount)}>
              {words.yes}
              <Point icon={Check} />
            </Button>
            <Button variant="outline" disabled={isSaving} onClick={() => setAsking(false)}>
              {words.cancel}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setText(saved);
                setHeld(null);
                onTry(null);
              }}
            >
              <Undo2 aria-hidden className="rtl:-scale-x-100" />
              {words.cancel}
            </Button>
            <Button variant="ghost" onClick={() => setAsking(true)}>
              {saveLabel}
            </Button>
          </div>
        ))}
      {hasFailed && <Failed />}
    </div>
  );
}
