import type { DatasetFigure, FocusMeasure } from "@myside/contracts";
import { useI18n } from "@/i18n/i18n";
import { FigureText, shortened } from "@/features/datasets/figure";

/** For a length on the screen only. What people read is always the exact text. */
export const sizeOf = (figure: Pick<DatasetFigure, "value"> | null) => Number(figure?.value ?? 0);
export const isZero = ({ value }: DatasetFigure) => value !== null && /^-?0(?:\.0+)?$/.test(value);

/** A change with its sign, which stands before the number in both languages. */
export function SignedFigure({ figure }: { figure: DatasetFigure }) {
  const { formatDecimal } = useI18n();
  const { value, unit, rounded } = figure;
  if (value === null || isZero(figure)) return <FigureText figure={figure} />;
  const plain = value.replace("-", "");
  const size = formatDecimal(rounded ? shortened(plain) : plain, unit !== null && unit !== "%");
  return (
    <bdi dir="ltr" className="tabular-nums">
      {value.startsWith("-") ? "−" : "+"}
      {size}
      {unit === "%" ? "%" : unit ? ` ${unit}` : ""}
    </bdi>
  );
}
/** A percentage as a sentence has it, with one digit after the point. */
export function useShare(): (figure: DatasetFigure) => string {
  const { formatDecimal } = useI18n();
  return ({ value }) => {
    if (value === null) return "–";
    const [whole = "0", rest = ""] = value.split(".");
    const rounded = Number(value).toFixed(1).replace(/\.0$/, "");
    return `${formatDecimal(rest === "" ? whole : rounded)}%`;
  };
}

export const keyOfMeasure = ({ op, field }: FocusMeasure) => `${op}:${field ?? ""}`;
/** Names are held apart by marks that only a sentence needs. A list and a label have none. */
export const plainText = (text: string) => text.replace(/[\u2066-\u2069]/g, "");
/** So that no line ends between an amount and its currency. */
export const together = (text: string) =>
  text.replace(/(\d) (?=[A-Z]{3}(?![\p{L}]))/gu, "$1\u00a0");
/** An amount as somebody types it, with or without commas. Null if it is none. */
export function amountTyped(text: string, canBeZero = false): string | null {
  const plain = text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[,\s٬]/g, "")
    .replace("٫", ".");
  if (!/^\d{1,15}(?:\.\d{1,6})?$/.test(plain)) return null;
  const [whole = "0", part = ""] = plain.split(".");
  const rest = part.replace(/0+$/, "");
  const amount = `${whole.replace(/^0+(?=\d)/, "")}${rest && `.${rest}`}`;
  return amount === "0" && !canBeZero ? null : amount;
}
