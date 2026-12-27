import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Mark } from "@/components/mark";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SessionProvider } from "@/features/session/session";
import { SignIn } from "@/features/session/sign-in";
import { PersonalLanguage } from "@/features/settings/use-preferences";
import { useI18n } from "@/i18n/i18n";
import { meQuery } from "@/lib/queries";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

/** Shows the app to a signed-in person, and sign-in to anyone else. */
export function SessionGate({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const me = useQuery(meQuery);

  if (me.data) {
    // Keyed by person, so that nothing on screen carries over to the next one.
    return (
      <SessionProvider key={me.data.user.id} me={me.data}>
        <PersonalLanguage />
        {children}
      </SessionProvider>
    );
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center justify-end px-2">
        <LanguageToggle />
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-start justify-center px-5 pt-[12dvh] pb-16">
        {me.isPending ? (
          <Mark working className="size-10" />
        ) : me.isError ? (
          <div role="alert" className="flex max-w-md flex-col items-start gap-4">
            <Notice tone="error" icon={CircleAlert} title={t.failure.help} />
            <Button disabled={me.isFetching} onClick={() => void me.refetch()}>
              {me.isFetching ? t.failure.retrying : t.failure.retry}
            </Button>
          </div>
        ) : (
          <SignIn />
        )}
      </main>
    </div>
  );
}
