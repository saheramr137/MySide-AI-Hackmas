import type { MemoryChange, MemorySuggestion } from "@myside/contracts";
import { Check, CircleAlert, Lightbulb } from "lucide-react";
import { describePreference } from "@/adapters/preference";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { PlaceOf } from "./place";
import { useDecideMemory } from "./use-memory";

interface MemorySuggestionCardProps {
  suggestion: MemorySuggestion;
  /** MySide noticed it by itself. Otherwise the person asked for it. */
  isHabit?: boolean;
}

/** Everything that would be remembered, and two answers. It never decides about a view. */
export function MemorySuggestionCard({ suggestion, isHabit = false }: MemorySuggestionCardProps) {
  const { t } = useI18n();
  const { decided, isDeciding, isGone, failed, decide } = useDecideMemory(suggestion);
  const { changes } = suggestion;
  const onlyForgets = changes.every(({ action }) => action === "forget");
  const title = isHabit ? t.memory.habit : onlyForgets ? t.memory.askForget : t.memory.ask;

  return (
    <div
      role="group"
      aria-label={title}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground"
    >
      <p className="flex items-start gap-2 font-semibold">
        <Lightbulb aria-hidden className="mt-0.5 size-4.5 shrink-0 text-primary" />
        {title}
      </p>
      <ul className="flex flex-col gap-2">
        {changes.map((change, index) => (
          <li key={index}>
            <Change change={change} />
          </li>
        ))}
      </ul>
      {!decided && !isGone && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={isDeciding} onClick={() => decide("confirm")}>
            {onlyForgets ? t.memory.forget : t.memory.remember}
          </Button>
          <Button variant="outline" disabled={isDeciding} onClick={() => decide("reject")}>
            {t.memory.notNow}
          </Button>
        </div>
      )}
      <div aria-live="polite" className="text-sm empty:hidden">
        {decided === "confirm" ? (
          <p className="flex items-start gap-1.5 text-safe">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
            {onlyForgets ? t.memory.forgotten : t.memory.remembered}
          </p>
        ) : decided === "reject" ? (
          <p className="text-muted-foreground">{t.memory.declined}</p>
        ) : (
          failed && (
            <p className="flex items-start gap-1.5 text-destructive">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {isGone ? t.memory.gone : t.memory.failed}
            </p>
          )
        )}
      </div>
    </div>
  );
}

function Change({ change }: { change: MemoryChange }) {
  const { t, formatNumber } = useI18n();
  if (change.action === "set") {
    const { ovenCapacity, locale } = change.settings;
    return (
      <>
        {ovenCapacity !== undefined && (
          <p>{t.memory.capacity(ovenCapacity === null ? null : formatNumber(ovenCapacity))}</p>
        )}
        {locale !== undefined && <p>{t.memory.language(locale)}</p>}
      </>
    );
  }
  const choice = describePreference(change.preference, t);
  return (
    <>
      <p>{change.action === "forget" ? t.memory.forgets(choice) : t.memory.prefers(choice)}</p>
      <p className="text-sm text-muted-foreground">
        <PlaceOf workspace={change.workspace} when={change.when} />
        {change.action === "remember" && change.replaces && (
          <span className="block">{t.memory.replaces(describePreference(change.replaces, t))}</span>
        )}
      </p>
    </>
  );
}
