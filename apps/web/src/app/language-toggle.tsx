import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";

/** Names the other language in that language, so its readers can find it. */
export function LanguageToggle() {
  const { locale, setLocale } = useI18n();
  const [next, name] =
    locale === "en" ? (["ar", "العربية"] as const) : (["en", "English"] as const);
  return (
    <Button
      variant="ghost"
      className="h-11 min-w-11 px-3"
      lang={next}
      onClick={() => setLocale(next)}
    >
      <Languages aria-hidden className="sm:hidden" />
      <span className="max-sm:sr-only">{name}</span>
    </Button>
  );
}
