import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/features/settings/use-preferences";

/** Names the other language in that language, so its readers can find it. */
export function LanguageToggle() {
  const { locale, choose } = useLanguage();
  const [next, name] =
    locale === "en" ? (["ar", "العربية"] as const) : (["en", "English"] as const);
  return (
    <Button variant="ghost" className="px-3 lg:text-xs" lang={next} onClick={() => choose(next)}>
      <Languages aria-hidden className="sm:hidden" />
      <span className="max-sm:sr-only">{name}</span>
    </Button>
  );
}
