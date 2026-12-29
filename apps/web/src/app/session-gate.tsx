import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Mark } from "@/components/mark";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SessionProvider } from "@/features/session/session";
import { PersonalLanguage } from "@/features/settings/use-preferences";
import { useI18n } from "@/i18n/i18n";
import { meQuery } from "@/lib/queries";
import { EntryFrame } from "./entry-frame";
import { SignInPage } from "./sign-in-page";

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
  if (me.isSuccess) return <SignInPage />;
  return (
    <EntryFrame>
      {me.isPending ? (
        <Mark working className="size-10" />
      ) : (
        <div role="alert" className="flex max-w-md flex-col items-start gap-4">
          <Notice tone="error" icon={CircleAlert} title={t.failure.help} />
          <Button disabled={me.isFetching} onClick={() => void me.refetch()}>
            {me.isFetching ? t.failure.retrying : t.failure.retry}
          </Button>
        </div>
      )}
    </EntryFrame>
  );
}
