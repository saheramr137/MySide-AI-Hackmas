import { cn } from "cn";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { BrandMark, Wordmark } from "@/components/brand";
import { DESKTOP, useMedia } from "@/hooks/use-media";
import { useI18n } from "@/i18n/i18n";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

/**
 * The page before the workspace: the way back, the language and theme, and one column. The name stands where it stands on
 * the public page, so it stays in place between the two. With a picture, it is beside the column, or above it on phones.
 */
export function EntryFrame({ aside, children }: { aside?: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  const isOnPicture = !useMedia(DESKTOP) && Boolean(aside);
  return (
    <div
      className={cn(
        "grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr]",
        aside && "lg:grid-cols-[minmax(27rem,5fr)_minmax(0,7fr)] lg:grid-rows-1",
      )}
    >
      <header
        className={cn(
          "z-10 col-start-1 row-start-1 flex min-h-16 items-center justify-between gap-2 self-start ps-[clamp(1.25rem,3.6vw,4.5rem)] pe-3 text-foreground lg:min-h-19",
          isOnPicture && "dark",
        )}
      >
        <Link
          to="/"
          aria-label={t.session.home}
          className="focus-ring flex min-h-11 items-center gap-2.25 rounded-md lg:gap-2.75"
        >
          <BrandMark className="h-7.5 lg:h-8.5" />
          <Wordmark className="mt-1 h-4.75 lg:h-5.25" />
        </Link>
        <div className="flex items-center gap-1">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>
      <main
        className={cn(
          "relative z-1 col-start-1 row-start-2 flex min-w-0 px-[clamp(1.25rem,3.6vw,4.5rem)] pt-6 pb-14",
          aside
            ? "lg:row-start-1 lg:items-center lg:pt-24 lg:pb-16"
            : "items-center justify-center",
        )}
      >
        {aside && (
          <span
            aria-hidden
            className="strips absolute inset-x-0 bottom-full h-10 rotate-180 bg-background lg:hidden"
          />
        )}
        {children}
      </main>
      {aside}
    </div>
  );
}
