import type { DemoRole } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleAlert, Info, TimerOff } from "lucide-react";
import { useSearchParams } from "react-router";
import { Button, Point } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { WorkingLight } from "@/components/working-light";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { demoHasEnded } from "@/lib/demo";
import { signInOptionsQuery } from "@/lib/queries";
import { useSignIn, useStartDemo } from "./session";

/** What the server says in the address when a sign-in did not work. */
const OUTCOMES = ["failed", "denied", "unverified", "full"] as const;

interface SignInProps {
  /** An account is pointed at or focused, before it is chosen. */
  onConsider: (role: DemoRole) => void;
}

export function SignIn({ onConsider }: SignInProps) {
  const { t } = useI18n();
  const options = useQuery(signInOptionsQuery);
  const signIn = useSignIn();
  const demo = useStartDemo();
  const hasDemo = options.data?.visitorDemo === true;
  const users = options.data?.demoUsers;
  const hasRealSignIn = options.data?.workos === true;
  const said = useSearchParams()[0].get("signin");
  const outcome = said && (OUTCOMES.find((known) => known === said) ?? "failed");
  // Until the server answers, nothing claims that this is a demonstration.
  const text = users && users.length > 0 ? t.session : t.session.signIn;

  return (
    <div className="flex w-full max-w-md flex-col gap-7">
      <title>{`${text.title} | MySide AI`}</title>
      <div className="flex flex-col gap-3">
        <h1 className="heading-statement">{text.title}</h1>
        <p className="text-lg text-pretty text-muted-foreground">{text.intro}</p>
      </div>
      {options.isPending && (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-muted-foreground">
            {t.session.loading}
          </p>
          <WorkingLight className="w-28" />
        </div>
      )}
      {options.isError && (
        <div role="alert" className="flex flex-col items-start gap-4">
          <Notice tone="error" icon={CircleAlert} title={t.failure.title}>
            <p>{t.failure.help}</p>
          </Notice>
          <Button disabled={options.isFetching} onClick={() => void options.refetch()}>
            {options.isFetching ? t.failure.retrying : t.failure.retry}
          </Button>
        </div>
      )}
      {outcome && (
        <div role="alert">
          <Notice tone="error" icon={CircleAlert} title={t.session.signIn[outcome]}>
            <p>{t.session.signIn[`${outcome}Help`]}</p>
          </Notice>
        </div>
      )}
      {demoHasEnded() && (
        <div role="status">
          <Notice icon={TimerOff} title={t.demo.over}>
            <p>{t.demo.overHelp}</p>
          </Notice>
        </div>
      )}
      {hasDemo && (
        <div className="flex flex-col items-start gap-3">
          <Button size="large" disabled={demo.isPending} onClick={() => demo.mutate()}>
            {demo.isPending ? t.demo.starting : t.demo.start}
            <Point icon={ArrowRight} />
          </Button>
          {demo.isPending && <WorkingLight className="w-28" />}
          <p className="text-sm text-pretty text-muted-foreground">{t.demo.startHint}</p>
          {demo.isError && (
            <div role="alert" className="w-full">
              <Notice
                tone="error"
                icon={CircleAlert}
                title={hasCode(demo.error, "RATE_LIMITED") ? t.demo.busy : t.demo.failed}
              />
            </div>
          )}
        </div>
      )}
      {hasRealSignIn && (
        <Button
          asChild
          size="large"
          variant={hasDemo ? "outline" : "default"}
          className="self-start"
        >
          {/* A page of the server, which leads to the sign-in service and back. */}
          <a href="/api/session/sign-in">
            {t.session.signIn.action}
            {hasDemo ? (
              <ArrowRight aria-hidden className="rtl:-scale-x-100" />
            ) : (
              <Point icon={ArrowRight} />
            )}
          </a>
        </Button>
      )}
      {/* Not beside the news that there is no room for a new account. */}
      {hasRealSignIn && options.data?.signUp && outcome !== "full" && (
        <div className="flex flex-col items-start gap-2">
          <Button asChild variant="outline">
            <a href="/api/session/sign-up">{t.session.signIn.create}</a>
          </Button>
          <p className="text-sm text-pretty text-muted-foreground">
            {options.data.openSignUp ? t.session.signIn.open : t.session.signIn.invitation}
          </p>
        </div>
      )}
      {users?.length === 0 && !hasRealSignIn && !hasDemo && (
        <Notice icon={Info} title={t.session.unavailable}>
          <p>{t.session.unavailableHelp}</p>
        </Notice>
      )}
      {users && users.length > 0 && (
        <ul aria-label={t.session.accounts} className="-mx-3 flex flex-col gap-1.5">
          {users.map((user) => (
            <li key={user.id}>
              <button
                type="button"
                disabled={signIn.isPending}
                onPointerEnter={() => onConsider(user.role)}
                onFocus={() => onConsider(user.role)}
                onClick={() => signIn.mutate(user.id)}
                className="focus-ring flex w-full cursor-pointer items-center gap-4 rounded-xl border bg-card/60 py-4 ps-5 pe-4 text-start transition-[border-color,background-color,box-shadow] hover:border-input hover:bg-card hover:shadow-raised focus-visible:bg-card disabled:pointer-events-none disabled:opacity-60"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="heading-lead">{t.session.roles[user.role]}</span>
                  <span className="text-sm text-pretty text-muted-foreground">
                    <bdi>{user.name}</bdi>. {t.session.duties[user.role]}
                  </span>
                </span>
                <Point icon={ArrowRight} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {signIn.isError && (
        <div role="alert">
          <Notice tone="error" icon={CircleAlert} title={t.session.failed} />
        </div>
      )}
    </div>
  );
}
