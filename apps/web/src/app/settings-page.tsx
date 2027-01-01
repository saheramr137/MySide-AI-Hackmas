import { Brain, CircleAlert, LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { PageBody, PageHeader } from "@/components/page-header";
import { Initial } from "@/components/initial";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useMe, useSignOut } from "@/features/session/session";
import { Choices } from "@/features/settings/choices";
import { Remembered } from "@/features/memory/remembered";
import { BatchCapacity } from "@/features/settings/batch-capacity";
import { ResetDemo } from "@/features/settings/reset-demo";
import { useLanguage } from "@/features/settings/use-preferences";
import { useTheme } from "@/hooks/use-theme";
import { VoiceSettings } from "@/features/speech/voice-settings";
import { useI18n } from "@/i18n/i18n";
import { AppShell } from "./app-shell";

export function SettingsPage() {
  const { t } = useI18n();
  const { user, role, permissions, demo } = useMe();
  const language = useLanguage();
  const { theme, toggle } = useTheme();
  const signOut = useSignOut();

  return (
    <AppShell title={t.settings.title} agent={null} agentSheet={null}>
      <PageHeader title={t.settings.title} note={t.settings.intro} />
      {/* One row for each setting: what it is on one side, and the choice on the other. */}
      <PageBody reading>
        <div className="-mt-6 divide-y lg:-mt-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 py-6">
            <Initial name={user.name} className="size-11 text-lg" />
            <p className="min-w-0 flex-1 basis-40">
              <bdi className="heading-section">{user.name}</bdi>
              <span className="block text-sm text-muted-foreground">{t.session.roles[role]}</span>
            </p>
            <Button variant="outline" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
              <LogOut aria-hidden className="rtl:-scale-x-100" />
              {demo ? t.demo.end : t.settings.signOut}
            </Button>
          </div>
          <Setting>
            <Choices
              label={t.settings.language}
              hint={t.settings.languageHint}
              options={[
                { value: "en", label: "English", lang: "en" },
                { value: "ar", label: "العربية", lang: "ar" },
              ]}
              value={language.locale}
              onChoose={language.choose}
            />
            {language.failed && (
              <div role="alert" className="mt-3">
                <Notice tone="error" icon={CircleAlert} title={t.settings.languageNotSaved} />
              </div>
            )}
          </Setting>
          <Setting>
            <Choices
              label={t.settings.theme}
              hint={t.settings.themeHint}
              options={[
                { value: "light", label: t.settings.light },
                { value: "dark", label: t.settings.dark },
              ]}
              value={theme}
              onChoose={(next) => {
                if (next !== theme) toggle();
              }}
            />
          </Setting>
          <Setting>
            <VoiceSettings />
          </Setting>
          {permissions.includes("orders.read") && (
            <Setting>
              <BatchCapacity />
            </Setting>
          )}
          <Setting>
            <div className="flex flex-col gap-3">
              <div>
                <h2 className="heading-section">{t.focus.known.title}</h2>
                <p className="text-sm text-pretty text-muted-foreground">{t.focus.known.help}</p>
              </div>
              <Button asChild variant="outline" className="w-fit">
                <Link to="/memory">
                  <Brain aria-hidden />
                  {t.focus.memory.linkNone}
                </Link>
              </Button>
            </div>
          </Setting>
          <Setting>
            <div className="flex flex-col gap-3">
              <div>
                <h2 id="remembered" tabIndex={-1} className="heading-section outline-none">
                  {t.memory.title}
                </h2>
                <p className="text-sm text-pretty text-muted-foreground">{t.memory.hint}</p>
              </div>
              <Remembered />
            </div>
          </Setting>
          {permissions.includes("demo.reset") && (
            <Setting>
              <ResetDemo />
            </Setting>
          )}
        </div>
      </PageBody>
    </AppShell>
  );
}

const Setting = ({ children }: { children: ReactNode }) => (
  <div className="@container py-6">{children}</div>
);
