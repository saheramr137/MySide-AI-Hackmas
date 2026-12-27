import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n, type Locale } from "@/i18n/i18n";

interface LanguageToggleProps {
  /** Changes the language and remembers it for a signed-in person. Without it, only this browser does. */
  onChoose?: (locale: Locale) => void;
}

/** Names the other language in that language, so its readers can find it. */
export function LanguageToggle({ onChoose }: LanguageToggleProps) {
  const { locale, setLocale } = useI18n();
  const choose = onChoose ?? setLocale;
  const [next, name] =
    locale === "en" ? (["ar", "العربية"] as const) : (["en", "English"] as const);
  return (
    <Button variant="ghost" className="px-3 lg:text-xs" lang={next} onClick={() => choose(next)}>
      <Languages aria-hidden className="sm:hidden" />
      <span className="max-sm:sr-only">{name}</span>
    </Button>
  );
}
