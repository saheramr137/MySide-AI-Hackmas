import type { DatasetFieldType, OpenReading } from "@myside/contracts";
import { cn } from "cn";
import { useMemo, type ReactNode } from "react";
import { useI18n } from "@/i18n/i18n";
import { select } from "@/components/ui/field";

/** What a person says about a column beyond its kind. Empty while nothing was chosen. */
export interface ReadingDetails {
  currency: string;
  decimal: "" | "point" | "comma";
}

/** The ones that people here use most, first. All others follow. */
const COMMON = ["EGP", "USD", "EUR", "SAR", "AED", "GBP"];

interface ChoiceProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
}

/** `options` are those that the symbol in the column can mean, if it has one. */
export function CurrencyChoice({
  id,
  value,
  onChange,
  options,
}: ChoiceProps & { options?: readonly string[] | undefined }) {
  const { t, locale } = useI18n();
  const words = t.data.settle;
  const shown = useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: "currency" });
    const all = options ?? Intl.supportedValuesOf("currency");
    const first = COMMON.filter((code) => all.includes(code));
    return [...first, ...all.filter((code) => !first.includes(code))].map((code) => ({
      code,
      name: names.of(code) ?? code,
    }));
  }, [locale, options]);
  return (
    <Labelled id={id} label={words.currency}>
      <select
        id={id}
        value={value}
        className={select}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{words.choose}</option>
        {shown.map(({ code, name }) => (
          <option key={code} value={code}>
            {`${code} – ${name}`}
          </option>
        ))}
      </select>
    </Labelled>
  );
}

export function DecimalChoice({ id, value, onChange }: ChoiceProps) {
  const { t } = useI18n();
  const words = t.data.settle;
  return (
    <Labelled id={id} label={words.decimal}>
      <select
        id={id}
        value={value}
        className={select}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{words.choose}</option>
        <option value="point">{words.point}</option>
        <option value="comma">{words.comma}</option>
      </select>
    </Labelled>
  );
}

export const openKind = (open: readonly OpenReading[], kind: OpenReading["kind"]) =>
  open.find((one) => one.kind === kind);

/** The reading that a column with amounts has, whatever is still open about it. */
export const amountReading = (type: DatasetFieldType | null) =>
  type === "money" || type === "percent" ? type : "number";

interface LabelledProps {
  id: string;
  label: ReactNode;
  /** Where there is room, the head of the column says it for all lines at once. The field keeps its name. */
  hasHead?: boolean;
  children: ReactNode;
}

export function Labelled({ id, label, hasHead = false, children }: LabelledProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label
        htmlFor={id}
        className={cn("text-sm font-medium", hasHead && "@3xl:sr-only @3xl:absolute")}
      >
        {label}
      </label>
      {children}
    </div>
  );
}
