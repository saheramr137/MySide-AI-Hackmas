import { Bookmark, FileUp, MessageCircleQuestion, ShieldCheck, Table2 } from "lucide-react";
import { Link } from "react-router";
import { BrandMark, Wordmark } from "@/components/brand";
import { DataExamples } from "@/features/landing/data-examples";
import { OpenWorkspace, useVisitorDemo } from "@/features/landing/open-workspace";
import { useI18n } from "@/i18n/i18n";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

const STEPS = { bring: FileUp, look: Table2, ask: MessageCircleQuestion, keep: Bookmark } as const;

/**
 * One person and their own data, whatever it is about. Working with others is a choice below.
 * No address leads here: the first page is `LandingPage`. It is kept for its examples and words.
 */
export function WelcomePage() {
  const { t } = useI18n();
  const words = t.welcome;
  const demo = useVisitorDemo("/data");
  return (
    <div className="overflow-x-clip">
      <title>{`MySide AI | ${words.title}`}</title>
      {/* Lit like a stage in both themes, as on every public page. */}
      <div className="dark bg-background text-foreground">
        <header className="mx-auto flex min-h-18 max-w-7xl flex-wrap items-center justify-between gap-x-4 ps-5 pe-3 sm:px-8">
          <p className="flex items-center gap-2.5 text-lg font-semibold">
            <BrandMark className="h-7.5" />
            <Wordmark className="mt-1 h-4.75" />
            <span className="sr-only">MySide AI</span>
          </p>
          <div className="flex items-center gap-1">
            {demo && (
              <Link
                to="/data"
                className="focus-ring flex h-11 items-center rounded-md px-3 text-sm font-medium transition-colors hover:text-primary"
              >
                {t.landing.signIn}
              </Link>
            )}
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </header>
        <main className="contents">
          <section
            aria-labelledby="welcome-title"
            className="mx-auto grid max-w-7xl items-center gap-x-14 gap-y-12 px-5 pt-10 pb-16 sm:px-8 lg:grid-cols-2 lg:py-24"
          >
            <div className="flex flex-col items-start gap-7">
              <h1 id="welcome-title" className="text-display font-semibold">
                <span className="block">{words.yours}</span>
                <span className="block text-primary">{words.answers}</span>
              </h1>
              <p className="max-w-md text-lg text-pretty text-muted-foreground">{words.intro}</p>
              <OpenWorkspace demo={demo} to="/data" />
            </div>
            <DataExamples />
          </section>
        </main>
      </div>

      <div className="mx-auto flex max-w-7xl flex-col gap-20 px-5 py-20 sm:px-8 lg:gap-28 lg:py-28">
        <section aria-labelledby="steps-title" className="flex flex-col gap-10">
          <h2 id="steps-title" className="max-w-4xl text-display-sm font-semibold">
            {words.steps.title}
          </h2>
          <ol className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(STEPS) as (keyof typeof STEPS)[]).map((step) => {
              const Icon = STEPS[step];
              return (
                <li key={step} className="flex flex-col gap-2 border-t pt-5">
                  <Icon aria-hidden className="size-6 text-primary" />
                  <h3 className="text-lg font-semibold">{words.steps[step].title}</h3>
                  <p className="text-muted-foreground">{words.steps[step].text}</p>
                </li>
              );
            })}
          </ol>
        </section>
        <section
          aria-labelledby="trust-title"
          className="grid gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]"
        >
          <h2 id="trust-title" className="text-display-sm font-semibold">
            {words.trust.title}
          </h2>
          <ul className="flex flex-col gap-4 text-lg">
            {words.trust.points.map((point) => (
              <li key={point} className="flex gap-3">
                <ShieldCheck aria-hidden className="mt-1 size-5 shrink-0 text-primary" />
                {point}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="team-title" className="flex flex-col items-start gap-5">
          <h2 id="team-title" className="max-w-4xl text-display-sm font-semibold">
            {words.team.title}
          </h2>
          <p className="max-w-xl text-lg text-pretty text-muted-foreground">{words.team.text}</p>
          <Link
            to="/bakery"
            className="focus-ring flex min-h-11 items-center rounded-sm font-medium underline decoration-input underline-offset-8 transition-colors hover:decoration-primary"
          >
            {words.team.example}
          </Link>
        </section>
      </div>
      <footer className="mx-auto max-w-7xl px-5 pb-10 text-sm text-muted-foreground sm:px-8">
        <p className="max-w-2xl border-t pt-6">{words.status}</p>
      </footer>
    </div>
  );
}
