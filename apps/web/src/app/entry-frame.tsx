import type { ReactNode } from "react";
import { Link } from "react-router";
import { Mark } from "@/components/mark";
import { useI18n } from "@/i18n/i18n";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

/** The page before the workspace: the way back, the language and theme, and one column. */
export function EntryFrame({ aside, children }: { aside?: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div
      className={
        aside ? "grid min-h-dvh lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]" : "grid min-h-dvh"
      }
    >
      {aside}
      <div className="flex flex-col">
        <header className="flex min-h-18 flex-wrap items-center justify-between ps-5 pe-3 sm:px-8">
          <Link
            to="/"
            aria-label={t.session.home}
            className="focus-ring flex min-h-11 items-center gap-2.5 rounded-md text-lg font-semibold"
          >
            <Mark className="size-7" />
            MySide
          </Link>
          <div className="flex items-center gap-1">
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex flex-1 items-start justify-center px-5 pt-10 pb-16 sm:px-8 lg:items-center lg:pt-0 lg:pb-18">
          {children}
        </main>
      </div>
    </div>
  );
}
