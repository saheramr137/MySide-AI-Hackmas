import { Languages, Moon, Sun } from "lucide-react";
import type { useTheme } from "@/hooks/use-theme";
import { useI18n } from "@/i18n/i18n";

/** Kept once for the page, so that the switch at the top and the one at the end always agree. */
export type ThemeChoice = ReturnType<typeof useTheme>;

/** Names the other language in that language, so its readers can find it. */
export function LanguageSwitch({ withIcon = false }: { withIcon?: boolean }) {
  const { locale, setLocale } = useI18n();
  const [next, name] =
    locale === "en" ? (["ar", "العربية"] as const) : (["en", "English"] as const);
  return (
    <button type="button" lang={next} className="plain" onClick={() => setLocale(next)}>
      {withIcon && <Languages aria-hidden className="me-2" />}
      {name}
    </button>
  );
}

export function ThemeSwitch({ choice, named = false }: { choice: ThemeChoice; named?: boolean }) {
  const { t } = useI18n();
  const label = choice.theme === "dark" ? t.theme.useLight : t.theme.useDark;
  const Icon = choice.theme === "dark" ? Sun : Moon;
  return (
    <button
      type="button"
      className="plain"
      aria-label={named ? undefined : label}
      title={named ? undefined : label}
      onClick={choice.toggle}
    >
      <Icon aria-hidden className={named ? "me-2" : undefined} />
      {named && label}
    </button>
  );
}
