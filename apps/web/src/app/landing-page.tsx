import { ArrowRight } from "lucide-react";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Mark } from "@/components/mark";
import { Button } from "@/components/ui/button";
import { OneSource } from "@/features/landing/one-source";
import { useWorlds, WorldsControls, WorldsScene } from "@/features/landing/worlds";
import { useI18n } from "@/i18n/i18n";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

// The renderer and its example records are below the first screen, so they load after it.
const RiskStory = lazy(async () => ({
  default: (await import("@/features/landing/story")).RiskStory,
}));
const LivingThreads = lazy(() => import("@/features/landing/living-threads"));
const TasksExample = lazy(async () => ({
  default: (await import("@/features/landing/story")).TasksExample,
}));

export function LandingPage() {
  const { t } = useI18n();
  const worlds = useWorlds();
  const demo = useVisitorDemo();

  return (
    <div className="overflow-x-clip">
      <title>{`MySide AI | ${t.landing.title}`}</title>
      {/* The opening is lit like a stage, so it is dark in both themes. */}
      <div className="dark relative isolate overflow-clip bg-background text-foreground">
        <div className="pointer-events-none absolute inset-0 -z-20">
          <Suspense fallback={null}>
            <LivingThreads isMoving={worlds.isMoving} />
          </Suspense>
        </div>
        <header className="mx-auto flex min-h-18 max-w-7xl flex-wrap items-center justify-between gap-x-4 ps-5 pe-3 sm:px-8">
          <p className="flex items-center gap-2.5 text-lg font-semibold">
            <Mark className="size-7" />
            MySide
          </p>
          <div className="flex items-center gap-1">
            {demo && (
              <Link
                to="/orders"
                className="focus-ring flex h-11 items-center rounded-md px-3 text-sm font-medium transition-colors hover:text-primary"
              >
                {t.landing.signIn}
              </Link>
            )}
            <nav aria-label={t.landing.nav.label} className="flex gap-1 max-md:hidden">
              <HeaderLink href="#safety">{t.landing.nav.safety}</HeaderLink>
              <HeaderLink href="#pilot">{t.landing.nav.pilot}</HeaderLink>
            </nav>
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </header>

        <main className="contents">
          <section
            aria-labelledby="landing-title"
            className="mx-auto grid max-w-7xl px-5 pb-8 sm:px-8 lg:min-h-[calc(100svh-4.5rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-rows-[1fr_auto]"
          >
            <div className="z-10 flex flex-col items-start gap-7 self-center pt-10 lg:py-10">
              <h1 id="landing-title" className="text-display font-semibold">
                <span className="block">{t.landing.sameData}</span>
                <span className="block text-primary">{t.landing.differentWorlds}</span>
              </h1>
              <p className="max-w-md text-lg text-pretty text-muted-foreground">
                {t.landing.intro}
              </p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <OpenWorkspace demo={demo} />
                <a
                  href="#safety"
                  className="focus-ring flex min-h-11 items-center rounded-sm font-medium underline decoration-input underline-offset-8 transition-colors hover:decoration-primary"
                >
                  {t.landing.seeSafety}
                </a>
              </div>
            </div>
            <div className="-z-10 mx-auto w-full max-w-xl self-center max-lg:mt-10 lg:-me-10 lg:max-w-none lg:pe-0">
              <WorldsScene world={worlds.world} isMoving={worlds.isMoving} />
            </div>
            <div className="lg:col-span-2">
              <WorldsControls worlds={worlds} />
            </div>
          </section>
          <section
            aria-labelledby="source-title"
            className="mx-auto max-w-7xl px-5 pt-24 pb-16 sm:px-8 lg:pt-32"
          >
            <Heading id="source-title" title={t.landing.source.title}>
              {t.landing.source.intro}
            </Heading>
            <OneSource />
          </section>
        </main>
      </div>

      <div className="mx-auto flex max-w-7xl flex-col gap-24 px-5 py-20 sm:px-8 lg:gap-36 lg:py-28">
        <section
          id="safety"
          aria-labelledby="safety-title"
          className="flex scroll-mt-10 flex-col gap-12 lg:gap-16"
        >
          <Heading id="safety-title" title={t.landing.story.title}>
            {t.landing.story.intro}
          </Heading>
          <Suspense fallback={<div className="min-h-160" />}>
            <RiskStory />
          </Suspense>
        </section>

        <section
          aria-labelledby="tasks-title"
          className="grid items-center gap-10 lg:grid-cols-[minmax(0,9fr)_minmax(0,5fr)] lg:gap-14"
        >
          <div className="lg:order-last">
            <Heading id="tasks-title" title={t.landing.tasks.title}>
              {t.landing.tasks.intro}
            </Heading>
          </div>
          <Suspense fallback={<div className="min-h-80" />}>
            <TasksExample />
          </Suspense>
        </section>
      </div>

      <div className="dark relative isolate overflow-clip bg-background text-foreground">
        <div aria-hidden className="landing-horizon" />
        <section
          id="pilot"
          aria-labelledby="start-title"
          className="mx-auto grid max-w-7xl gap-14 px-5 pt-24 pb-16 sm:px-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-end lg:pt-36"
        >
          <div className="flex flex-col items-start gap-8">
            <h2 id="start-title" className="text-display-sm font-semibold">
              {t.landing.start.title}
            </h2>
            <p className="max-w-md text-lg text-pretty text-muted-foreground">
              {t.landing.start.text}
            </p>
            <OpenWorkspace demo={demo} />
          </div>
          <div className="flex flex-col gap-3 border-t pt-6">
            <h3 className="font-semibold">{t.landing.pilot.title}</h3>
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-display-sm font-semibold tabular-nums">
                {t.landing.pilot.price}
              </span>
              <span className="text-muted-foreground">{t.landing.pilot.per}</span>
            </p>
            <p className="max-w-sm text-muted-foreground">{t.landing.pilot.note}</p>
          </div>
        </section>
        <footer className="mx-auto max-w-7xl px-5 pb-10 text-sm text-muted-foreground sm:px-8">
          <p className="max-w-2xl border-t pt-6">{t.landing.status}</p>
        </footer>
      </div>
    </div>
  );
}

interface VisitorDemo {
  isStarting: boolean;
  start: () => void;
}

/** Null until the server has said that anyone can try the app, which is asked after the page has appeared. */
function useVisitorDemo(): VisitorDemo | null {
  const navigate = useNavigate();
  const [isOffered, setIsOffered] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  useEffect(() => {
    let isShown = true;
    void import("@/features/demo/start")
      .then(({ demoIsOffered }) => demoIsOffered())
      .then((offered) => {
        if (isShown) setIsOffered(offered);
      });
    return () => {
      isShown = false;
    };
  }, []);
  if (!isOffered) return null;
  return {
    isStarting,
    start: () => {
      setIsStarting(true);
      void import("@/features/demo/start")
        .then(({ startDemo }) => startDemo())
        // The next page offers it again, and explains why it did not work.
        .catch(() => undefined)
        .then(() => navigate("/orders", { viewTransition: true }));
    },
  };
}

function OpenWorkspace({ demo }: { demo: VisitorDemo | null }) {
  const { t } = useI18n();
  const arrow = <ArrowRight aria-hidden className="rtl:-scale-x-100" />;
  if (demo) {
    return (
      <Button size="large" disabled={demo.isStarting} onClick={demo.start}>
        {demo.isStarting ? t.demo.starting : t.demo.start}
        {arrow}
      </Button>
    );
  }
  return (
    <Button asChild size="large">
      <Link to="/orders" viewTransition>
        {t.landing.open}
        {arrow}
      </Link>
    </Button>
  );
}

function HeaderLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      className="focus-ring flex h-11 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
    >
      {children}
    </a>
  );
}

function Heading({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      <h2 id={id} className="max-w-4xl text-display-sm font-semibold">
        {title}
      </h2>
      <p className="max-w-xl text-lg text-pretty text-muted-foreground">{children}</p>
    </div>
  );
}
