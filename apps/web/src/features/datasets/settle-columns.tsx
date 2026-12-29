import type { ConfirmReadingsRequest, DatasetSummary, DiscoveryResponse } from "@myside/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleHelp } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useActionId } from "@/hooks/use-action-id";
import { useI18n } from "@/i18n/i18n";
import { confirmReadings, datasetsQuery } from "./queries";
import { amountReading, CurrencyChoice, DecimalChoice, Labelled, openKind } from "./reading-fields";
import { select } from "./select";

type Open = DiscoveryResponse["toConfirm"][number];
type Column = ConfirmReadingsRequest["columns"][number];

interface Answers {
  order?: string;
  quantity?: string;
  currency?: string;
  decimal?: string;
}

/** Null until everything that is open about the column has been answered. */
function columnOf({ field: name, type, open }: Open, answers: Answers): Column | null {
  const { order, quantity, currency, decimal } = answers;
  if (openKind(open, "date_order")) {
    return order ? { name, reading: order as "day_first" | "month_first" } : null;
  }
  if (openKind(open, "quantity_or_identifier")) {
    if (quantity === "identifier") return { name, reading: "text" };
    if (!quantity) return null;
  }
  if (openKind(open, "currency_symbol") && !currency) return null;
  if (openKind(open, "decimal_mark") && !decimal) return null;
  return {
    name,
    reading: amountReading(type),
    ...(currency && { currency }),
    ...(decimal && { decimal: decimal as "point" | "comma" }),
  };
}

interface SettleColumnsProps {
  dataset: DatasetSummary;
  toConfirm: DiscoveryResponse["toConfirm"];
}

/** Asks what the values of a column leave open. Until then MySide calculates nothing with it that could be wrong. */
export function SettleColumns({ dataset, toConfirm }: SettleColumnsProps) {
  const { t } = useI18n();
  const words = t.data.settle;
  const id = useId();
  const client = useQueryClient();
  const actionId = useActionId();
  const [answers, setAnswers] = useState<Record<string, Answers>>({});
  const [isEmpty, setIsEmpty] = useState(false);
  const saving = useMutation({
    mutationFn: (columns: Column[]) => {
      const request = { version: dataset.version, columns };
      return confirmReadings(dataset.id, { ...request, actionId: actionId(request) });
    },
    // Everything that was calculated with the column is out of date.
    onSettled: () => client.invalidateQueries({ queryKey: datasetsQuery.queryKey }),
  });
  if (toConfirm.length === 0) return null;
  const answer = (field: string, part: Answers) => {
    setIsEmpty(false);
    setAnswers((current) => ({ ...current, [field]: { ...current[field], ...part } }));
  };

  return (
    <form
      aria-labelledby={`${id}-title`}
      className="@container mt-6 flex flex-col gap-4 rounded-lg border p-5"
      onSubmit={(event) => {
        event.preventDefault();
        const columns = toConfirm.flatMap((one) => columnOf(one, answers[one.field] ?? {}) ?? []);
        setIsEmpty(columns.length === 0);
        if (columns.length > 0) saving.mutate(columns);
      }}
    >
      <div className="flex gap-3">
        <CircleHelp aria-hidden className="mt-1 size-4.5 shrink-0 text-urgent" />
        <div>
          <h2 id={`${id}-title`} className="font-semibold">
            {words.title}
          </h2>
          <p className="text-sm text-muted-foreground">{words.help}</p>
        </div>
      </div>
      <ul className="flex flex-col gap-4">
        {toConfirm.map(({ field, open }, index) => {
          const key = `${id}-${index}`;
          const own = answers[field] ?? {};
          const order = openKind(open, "date_order");
          const quantity = openKind(open, "quantity_or_identifier");
          const currency = openKind(open, "currency_symbol");
          const isAmount = own.quantity !== "identifier";
          return (
            <li key={field} className="border-t pt-4">
              <fieldset className="grid gap-3 @lg:grid-cols-2">
                <legend className="mb-2 font-medium wrap-anywhere">
                  <bdi>{field}</bdi>
                </legend>
                {order && (
                  <PlainChoice
                    id={`${key}-order`}
                    label={words.order}
                    value={own.order ?? ""}
                    options={[
                      ["day_first", t.data.importing.readings.day_first],
                      ["month_first", t.data.importing.readings.month_first],
                    ]}
                    onChange={(value) => answer(field, { order: value })}
                  />
                )}
                {quantity && (
                  <PlainChoice
                    id={`${key}-quantity`}
                    label={words.quantity}
                    value={own.quantity ?? ""}
                    options={[
                      ["quantity", t.data.importing.readings.number],
                      ["identifier", t.data.importing.readings.text],
                    ]}
                    onChange={(value) => answer(field, { quantity: value })}
                  />
                )}
                {currency && (
                  <CurrencyChoice
                    id={`${key}-currency`}
                    value={own.currency ?? ""}
                    options={currency.options}
                    onChange={(value) => answer(field, { currency: value })}
                  />
                )}
                {isAmount && openKind(open, "decimal_mark") && (
                  <DecimalChoice
                    id={`${key}-decimal`}
                    value={own.decimal ?? ""}
                    onChange={(value) => answer(field, { decimal: value })}
                  />
                )}
              </fieldset>
            </li>
          );
        })}
      </ul>
      <div role="alert" className="text-sm text-destructive empty:hidden">
        {(isEmpty || saving.isError) && (
          <p className="flex gap-2">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {isEmpty ? words.needOne : words.failed}
          </p>
        )}
      </div>
      <Button type="submit" className="w-fit" disabled={saving.isPending}>
        {saving.isPending ? words.saving : words.save}
      </Button>
    </form>
  );
}

interface PlainChoiceProps {
  id: string;
  label: string;
  value: string;
  options: [value: string, text: string][];
  onChange: (value: string) => void;
}

function PlainChoice({ id, label, value, options, onChange }: PlainChoiceProps) {
  const { t } = useI18n();
  return (
    <Labelled id={id} label={label}>
      <select
        id={id}
        value={value}
        className={select}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t.data.settle.choose}</option>
        {options.map(([one, text]) => (
          <option key={one} value={one}>
            {text}
          </option>
        ))}
      </select>
    </Labelled>
  );
}
