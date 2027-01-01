import { TrayCapacitySchema } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { CircleAlert, Info } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { preferencesQuery } from "@/lib/queries";
import { useSavePreferences } from "./use-preferences";

/** How many units fit in one batch, as the person confirmed it. Nothing is assumed until they save it here. */
export function BatchCapacity() {
  const { t } = useI18n();
  const query = useQuery(preferencesQuery);

  if (query.isPending) {
    return (
      <p role="status" className="text-muted-foreground">
        {t.settings.loading}
      </p>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-4">
        <Notice tone="error" icon={CircleAlert} title={t.settings.failed} />
        <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
          {query.isFetching ? t.failure.retrying : t.failure.retry}
        </Button>
      </div>
    );
  }
  if (!query.data) {
    return (
      <Notice icon={Info} title={t.settings.capacity.unavailable}>
        <p>{t.settings.capacity.unavailableHelp}</p>
      </Notice>
    );
  }
  return <CapacityForm confirmed={query.data.preferences.ovenCapacity} />;
}

function CapacityForm({ confirmed }: { confirmed: number | null }) {
  const { t, formatNumber } = useI18n();
  const id = useId();
  const save = useSavePreferences();
  const [text, setText] = useState(confirmed === null ? "" : String(confirmed));
  const [invalid, setInvalid] = useState(false);

  const error = invalid
    ? t.settings.capacity.invalid
    : save.isError
      ? hasCode(save.error, "STALE_VERSION")
        ? t.settings.changed
        : t.settings.notSaved
      : null;

  function submit() {
    const value = text.trim() === "" ? null : Number(text);
    const isValid = value === null || TrayCapacitySchema.safeParse(value).success;
    setInvalid(!isValid);
    if (isValid) save.mutate({ ovenCapacity: value });
  }

  return (
    <form
      noValidate
      className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="min-w-0 flex-1 basis-60">
        <label htmlFor={id} className="heading-section">
          {t.settings.capacity.label}
        </label>
        <div id={`${id}-hint`} aria-live="polite" className="text-sm text-pretty">
          {error ? (
            <p className="flex items-start gap-1.5 text-destructive">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          ) : save.isSuccess ? (
            <p className="text-safe">
              {confirmed === null
                ? t.settings.capacity.cleared
                : t.settings.capacity.saved(formatNumber(confirmed))}
            </p>
          ) : (
            <p className="text-muted-foreground">{t.settings.capacity.hint}</p>
          )}
        </div>
      </div>
      <div className="flex gap-2">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          max={48}
          value={text}
          aria-invalid={invalid}
          aria-describedby={`${id}-hint`}
          onChange={(event) => {
            setText(event.target.value);
            setInvalid(false);
            save.reset();
          }}
          className={cn(field, "w-20 tabular-nums")}
        />
        <Button type="submit" disabled={save.isPending}>
          {t.settings.save}
        </Button>
      </div>
    </form>
  );
}
