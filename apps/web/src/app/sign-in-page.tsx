import type { MeResponse } from "@myside/contracts";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { Mark } from "@/components/mark";
import { DataExamples } from "@/features/landing/data-examples";
import { WorldsScene } from "@/features/landing/worlds";
import { SignIn } from "@/features/session/sign-in";
import { useI18n } from "@/i18n/i18n";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

const LivingThreads = lazy(() => import("@/features/landing/living-threads"));

/** The view each account works with, as the scene arranges it. */
const WORLD_OF = { owner: "pickup", baker: "trays" } as const;

/** The scene answers the account being considered, and otherwise stays still beside the choice. */
function BakeryAside({ role }: { role: MeResponse["role"] }) {
  const { t } = useI18n();
  const world = WORLD_OF[role];

  return (
    <aside
      aria-label={t.landing.title}
      className="dark relative isolate m-2.5 me-0 hidden flex-col justify-between gap-6 overflow-clip lg:sticky lg:top-2.5 lg:h-[calc(100dvh-1.25rem)] rounded-xl border bg-background p-10 text-foreground lg:flex xl:p-12"
    >
      <div className="absolute inset-0 -z-10">
        <Suspense fallback={null}>
          <LivingThreads isMoving={false} />
        </Suspense>
      </div>
      <p className="text-display-sm font-semibold">
        <span className="block">{t.landing.sameData}</span>
        <span className="block text-primary">{t.landing.differentWorlds}</span>
      </p>
      {/* As wide as the height allows, so that the choice and the scene fit one screen. */}
      <div className="w-[min(100%,100dvh-21rem)] self-center">
        <WorldsScene world={world} isMoving={false} />
      </div>
      <div>
        <p className="font-semibold">{t.landing.worlds.whose[world]}</p>
        <p className="text-sm text-muted-foreground">{t.landing.worlds.caption}</p>
      </div>
    </aside>
  );
}

/** What the workspace is for, in its own charts. */
function DataAside() {
  const { t } = useI18n();
  return (
    <aside
      aria-label={t.welcome.title}
      className="dark m-2.5 me-0 hidden flex-col justify-center gap-10 rounded-xl border bg-background p-10 text-foreground lg:sticky lg:top-2.5 lg:flex lg:h-[calc(100dvh-1.25rem)] xl:p-12"
    >
      <p className="text-display-sm font-semibold">
        <span className="block">{t.welcome.yours}</span>
        <span className="block text-primary">{t.welcome.answers}</span>
      </p>
      <DataExamples />
    </aside>
  );
}

/** Beside the choice of an account is what the person is about to open: the example bakery, or their own data. */
export function SignInPage() {
  const [role, setRole] = useState<MeResponse["role"]>("owner");
  const isBakery = /^\/(orders|tasks)/.test(useLocation().pathname);
  return (
    <EntryFrame aside={isBakery ? <BakeryAside role={role} /> : <DataAside />}>
      <SignIn onConsider={setRole} />
    </EntryFrame>
  );
}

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
