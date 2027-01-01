import { cn } from "cn";
import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n, type Locale } from "@/i18n/i18n";

interface LanguageToggleProps {
  /** Changes the language and remembers it for a signed-in person. Without it, only this browser does. */
  onChoose?: (locale: Locale) => void;
  /** Only a sign, where there is no room for the word. */
  isSmall?: boolean;
}

/** Names the other language in that language, so its readers can find it. */
export function LanguageToggle({ onChoose, isSmall = false }: LanguageToggleProps) {
  const { locale, setLocale } = useI18n();
  const choose = onChoose ?? setLocale;
  const [next, name] =
    locale === "en" ? (["ar", "العربية"] as const) : (["en", "English"] as const);
  return (
    <Button
      variant="ghost"
      size={isSmall ? "icon" : "default"}
      className={cn("rounded-md", !isSmall && "px-2.5")}
      lang={next}
      title={isSmall ? name : undefined}
      onClick={() => choose(next)}
    >
      <Languages aria-hidden />
      <span className={isSmall ? "sr-only" : undefined}>{name}</span>
    </Button>
  );
}
