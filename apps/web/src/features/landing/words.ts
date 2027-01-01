import { landingWords, type LandingWords } from "@/i18n/landing";
import { useI18n } from "@/i18n/i18n";

export function useWords(): LandingWords {
  return landingWords[useI18n().locale];
}
