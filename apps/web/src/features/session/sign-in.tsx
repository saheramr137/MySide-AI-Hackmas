import type { MeResponse } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleAlert, Info, TimerOff } from "lucide-react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { demoHasEnded } from "@/lib/demo";
import { signInOptionsQuery } from "@/lib/queries";
import { useSignIn, useStartDemo } from "./session";

interface SignInProps {
  /** An account is pointed at or focused, before it is chosen. */
  onConsider: (role: MeResponse["role"]) => void;
}

export function SignIn({ onConsider }: SignInProps) {
  const { t } = useI18n();
  const options = useQuery(signInOptionsQuery);
  const signIn = useSignIn();
  const demo = useStartDemo();
  const hasDemo = options.data?.visitorDemo === true;
  const users = options.data?.demoUsers;
  const hasRealSignIn = options.data?.workos === true;
  // The server leads back here when a sign-in did not work. Anything but "denied" can be tried again.
  const outcome = useSearchParams()[0].get("signin");
  // Until the server answers, nothing claims that this is a demonstration.
  const text = users && users.length > 0 ? t.session : t.session.signIn;

  return (
    <div className="flex w-full max-w-md flex-col gap-8">
      <title>{`${text.title} | MySide AI`}</title>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{text.title}</h1>
        <p className="text-muted-foreground">{text.intro}</p>
      </div>
      {options.isPending && (
        <p role="status" className="text-muted-foreground">
          {t.session.loading}
        </p>
      )}
      {options.isError && (
        <div role="alert" className="flex flex-col items-start gap-4">
          <Notice tone="error" icon={CircleAlert} title={t.failure.help} />
          <Button disabled={options.isFetching} onClick={() => void options.refetch()}>
            {options.isFetching ? t.failure.retrying : t.failure.retry}
          </Button>
        </div>
      )}
      {outcome && (
        <div role="alert">
          <Notice
            tone="error"
            icon={CircleAlert}
            title={outcome === "denied" ? t.session.signIn.denied : t.session.signIn.failed}
          >
            <p>
              {outcome === "denied" ? t.session.signIn.deniedHelp : t.session.signIn.failedHelp}
            </p>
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
        <div className="flex flex-col gap-3">
          <Button size="large" disabled={demo.isPending} onClick={() => demo.mutate()}>
            {demo.isPending ? t.demo.starting : t.demo.start}
            <ArrowRight aria-hidden className="rtl:-scale-x-100" />
          </Button>
          <p className="text-sm text-pretty text-muted-foreground">{t.demo.startHint}</p>
          {demo.isError && (
            <div role="alert">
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
        <Button asChild size="large" variant={hasDemo ? "outline" : "default"}>
          {/* A page of the server, which leads to the sign-in service and back. */}
          <a href="/api/session/sign-in">
            {t.session.signIn.action}
            <ArrowRight aria-hidden className="rtl:-scale-x-100" />
          </a>
        </Button>
      )}
      {users?.length === 0 && !hasRealSignIn && !hasDemo && (
        <Notice icon={Info} title={t.session.unavailable}>
          <p>{t.session.unavailableHelp}</p>
        </Notice>
      )}
      {users && users.length > 0 && (
        <ul aria-label={t.session.accounts} className="flex flex-col gap-3">
          {users.map((user) => (
            <li key={user.id}>
              <button
                type="button"
                disabled={signIn.isPending}
                onPointerEnter={() => onConsider(user.role)}
                onFocus={() => onConsider(user.role)}
                onClick={() => signIn.mutate(user.id)}
                className="group focus-ring flex w-full cursor-pointer items-center gap-4 rounded-lg border bg-card p-5 text-start transition-[border-color,box-shadow] hover:border-input hover:shadow-raised active:border-primary disabled:pointer-events-none disabled:opacity-60"
              >
                <span className="flex flex-1 flex-col">
                  <span className="text-lg font-semibold">{t.session.roles[user.role]}</span>
                  <span className="text-sm text-muted-foreground">
                    <bdi>{user.name}</bdi>. {t.session.duties[user.role]}
                  </span>
                </span>
                <ArrowRight
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground group-hover:text-primary rtl:-scale-x-100"
                />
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
