import { useQuery } from "@tanstack/react-query";
import { CloudOff } from "lucide-react";
import type { ReactNode } from "react";
import { StatePanel } from "@/components/state-panel";
import { Button } from "@/components/ui/button";
import { WorkingLight } from "@/components/working-light";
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
        // Usually this takes a moment only, which needs no sign at all.
        <WorkingLight className="w-28 animate-fade fill-mode-backwards delay-500" />
      ) : (
        <div role="alert" className="w-full max-w-lg">
          <StatePanel
            icon={CloudOff}
            title={t.failure.title}
            actions={
              <Button disabled={me.isFetching} onClick={() => void me.refetch()}>
                {me.isFetching ? t.failure.retrying : t.failure.retry}
              </Button>
            }
          >
            <p>{t.failure.help}</p>
          </StatePanel>
        </div>
      )}
    </EntryFrame>
  );
}
