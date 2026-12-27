import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleAlert, Info } from "lucide-react";
import { Mark } from "@/components/mark";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { signInOptionsQuery } from "@/lib/queries";
import { useSignIn } from "./session";

export function SignIn() {
  const { t } = useI18n();
  const options = useQuery(signInOptionsQuery);
  const signIn = useSignIn();
  const users = options.data?.demoUsers;

  return (
    <div className="flex w-full max-w-md flex-col gap-6">
      <title>{`${t.session.title} | MySide AI`}</title>
      <Mark className="size-10" />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold ltr:tracking-tight">{t.session.title}</h1>
        <p className="text-muted-foreground">{t.session.intro}</p>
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
      {users?.length === 0 && (
        <Notice icon={Info} title={t.session.unavailable}>
          <p>{t.session.unavailableHelp}</p>
        </Notice>
      )}
      {users && users.length > 0 && (
        <ul aria-label={t.session.accounts} className="flex flex-col gap-2">
          {users.map((user) => (
            <li key={user.id}>
              <button
                type="button"
                disabled={signIn.isPending}
                onClick={() => signIn.mutate(user.id)}
                className="group focus-ring flex w-full cursor-pointer items-center gap-4 rounded-lg border bg-card p-4 text-start transition-colors hover:border-input disabled:pointer-events-none disabled:opacity-60"
              >
                <span className="flex flex-1 flex-col">
                  <span className="font-semibold">{t.session.roles[user.role]}</span>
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
