import { createContext, use, useState, type ReactNode } from "react";
import { ar } from "./ar";
import { en, type Messages } from "./en";

const LOCALES = {
  en: { messages: en, dir: "ltr", formatting: "en-US" },
  ar: { messages: ar, dir: "rtl", formatting: "ar-EG" },
} as const;

export type Locale = keyof typeof LOCALES;

/** The words of one language, whatever the page is in: a reply is in the language of its question. */
export const inLanguage = (locale: Locale): { t: Messages; dir: "ltr" | "rtl" } => ({
  t: LOCALES[locale].messages,
  dir: LOCALES[locale].dir,
});

export interface I18n {
  locale: Locale;
  t: Messages;
  /** "16:55" becomes "4:55 PM" or "٤:٥٥ م". */
  formatClockTime: (value: string) => string;
  formatNumber: (value: number) => string;
  /** Every digit of an exact decimal text is kept: "1250.10" becomes "1,250.10" or "١٬٢٥٠٫١٠". */
  formatDecimal: (value: string, isMoney?: boolean) => string;
  /** "2026-01-31" becomes "Jan 31, 2026", and "2026-01" "Jan 2026". Anything else stays as it is. */
  formatDay: (value: string) => string;
  /** A moment such as "2026-01-31T14:05:00.000Z", on the clock of the person's device. */
  formatMoment: (value: string) => string;
  /** 65 becomes "1:05" or "١:٠٥". */
  formatDuration: (seconds: number) => string;
  /** "a, b, and c" in the words of the language. */
  formatList: (items: readonly string[]) => string;
  setLocale: (locale: Locale) => void;
}

// index.html applies the saved or browser language before first paint, using the same key.
const STORAGE_KEY = "myside-locale";

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() =>
    document.documentElement.lang === "ar" ? "ar" : "en",
  );
  const { messages, formatting } = LOCALES[locale];

  // Wall-clock times have no time zone, so none is applied.
  const clock = new Intl.DateTimeFormat(formatting, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const number = new Intl.NumberFormat(formatting);
  const formatDecimal = (value: string, isMoney = false) => {
    if (!/^-?\d+(\.\d+)?$/.test(value)) return value;
    const given = value.split(".")[1]?.length ?? 0;
    // "0.5" of a currency is written "0.50", which is the same amount.
    const places = Math.min(isMoney && given === 1 ? 2 : given, 100);
    // As text, because a number would lose digits after the sixteenth.
    return new Intl.NumberFormat(formatting, {
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    }).format(value as `${number}`);
  };
  const month = new Intl.DateTimeFormat(formatting, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const day = new Intl.DateTimeFormat(formatting, { dateStyle: "medium", timeZone: "UTC" });
  const moment = new Intl.DateTimeFormat(formatting, { dateStyle: "medium", timeStyle: "short" });
  const list = new Intl.ListFormat(formatting, { type: "conjunction" });
  const twoDigits = new Intl.NumberFormat(formatting, { minimumIntegerDigits: 2 });

  function setLocale(next: Locale) {
    document.documentElement.lang = next;
    document.documentElement.dir = LOCALES[next].dir;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable; the choice then lasts until reload.
    }
    setLocaleState(next);
  }

  return (
    <I18nContext
      value={{
        locale,
        t: messages,
        formatClockTime: (value) => clock.format(new Date(`1970-01-01T${value}:00Z`)),
        formatNumber: (value) => number.format(value),
        formatDecimal,
        formatDay: (value) => {
          const time = /^\d{4}-\d{2}(-\d{2})?$/.test(value)
            ? Date.parse(`${value.length === 7 ? `${value}-01` : value}T00:00:00Z`)
            : NaN;
          if (Number.isNaN(time)) return value;
          return (value.length === 7 ? month : day).format(time);
        },
        formatMoment: (value) => moment.format(new Date(value)),
        formatDuration: (seconds) =>
          `${number.format(Math.floor(seconds / 60))}:${twoDigits.format(seconds % 60)}`,
        formatList: (items) => list.format(items),
        setLocale,
      }}
    >
      {children}
    </I18nContext>
  );
}

export function useI18n(): I18n {
  const context = use(I18nContext);
  if (!context) throw new Error("useI18n needs an I18nProvider");
  return context;
}
