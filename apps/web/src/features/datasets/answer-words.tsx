import type { DatasetQueryResponse } from "@myside/contracts";
import { cn } from "cn";
import { Info } from "lucide-react";
import { inLanguage, useI18n, type Locale } from "@/i18n/i18n";

type Told = Extract<DatasetQueryResponse, { kind: "answer" }>["told"];

/** The server writes 1,234.5 in both languages. On an Arabic page the numbers around it are ١٬٢٣٤٫٥. */
function inOwnDigits(text: string): string {
  const SIGNS: Record<string, string> = { ",": "٬", ".": "٫" };
  return (
    text
      // What stands between these marks is a name from the table, and stays as it is.
      .split(/(\u2068[^\u2069]*\u2069)/)
      .map((part, index) =>
        index % 2 === 1
          ? part
          : part
              .replace(/\d(?:[\d.,]*\d)?/g, (number) =>
                number.replace(/[\d.,]/g, (one) => SIGNS[one] ?? "٠١٢٣٤٥٦٧٨٩"[Number(one)] ?? one),
              )
              // As Arabic writes them with these digits: its own percent sign, and a minus that is read first.
              .replace(/(?<=[٠-٩])%/g, "٪")
              .replace(/\u200e-(?=[٠-٩])/g, "\u061c-"),
      )
      .join("")
  );
}

interface AnswerWordsProps {
  told: Told;
  /** Of the question. The page can be in another one. */
  language: Locale | undefined;
  /** Without what the page says in a place of its own: how the question was understood, and what is missing. */
  isShort?: boolean;
  className?: string;
}

/** What the server says about an answer. It writes every sentence from the calculated result, and no model does. */
export function AnswerWords({ told, language, isShort = false, className }: AnswerWordsProps) {
  const { locale } = useI18n();
  const written = language ?? locale;
  const wordsOf = ({ text }: Told[number]) =>
    written === "ar" && locale === "ar" ? inOwnDigits(text.ar) : text[written];
  const isNote = ({ kind }: Told[number]) => kind === "note" || kind === "understood";
  const notes = isShort ? [] : told.filter(isNote);
  /** Sentences of one kind belong together. The table and the chart have the rest of the room. */
  const paragraphs: Told[] = [];
  for (const part of told) {
    if (isNote(part)) continue;
    const before = paragraphs.at(-1);
    if (before?.[0]?.kind === part.kind) before.push(part);
    else paragraphs.push([part]);
  }
  return (
    <div
      lang={written}
      dir={inLanguage(written).dir}
      className={cn("flex flex-col gap-2 text-pretty", className)}
    >
      {paragraphs.map((parts, index) => (
        <p key={index} className="wrap-anywhere">
          {parts.map(wordsOf).join(" ")}
        </p>
      ))}
      {notes.length > 0 && (
        <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {notes.map((part, index) => (
            <li key={index} className="flex gap-2">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere">{wordsOf(part)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
