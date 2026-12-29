import { CircleAlert, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useMe, useSignOut } from "@/features/session/session";
import { Choices } from "@/features/settings/choices";
import { Remembered } from "@/features/memory/remembered";
import { OvenCapacity } from "@/features/settings/oven-capacity";
import { ResetDemo } from "@/features/settings/reset-demo";
import { useLanguage } from "@/features/settings/use-preferences";
import { WorkspaceTitle } from "@/features/workspace/workspace-title";
import { useTheme } from "@/hooks/use-theme";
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
      <div className="mx-auto max-w-2xl">
        <div>
          <WorkspaceTitle>{t.settings.title}</WorkspaceTitle>
          <p className="mt-1 text-muted-foreground">{t.settings.intro}</p>
        </div>
        {/* One panel, one row for each setting. */}
        <div className="mt-6 divide-y overflow-hidden rounded-xl border bg-card *:p-4 sm:*:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-subtle/50">
            <p>
              <bdi className="font-semibold">{user.name}</bdi>
              <span className="block text-sm text-muted-foreground">{t.session.roles[role]}</span>
            </p>
            <Button variant="outline" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
              <LogOut aria-hidden className="rtl:-scale-x-100" />
              {demo ? t.demo.end : t.settings.signOut}
            </Button>
          </div>
          <div className="flex flex-col gap-2">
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
              <div role="alert">
                <Notice tone="error" icon={CircleAlert} title={t.settings.languageNotSaved} />
              </div>
            )}
          </div>
          <div>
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
          </div>
          {permissions.includes("orders.read") && (
            <div>
              <OvenCapacity />
            </div>
          )}
          <div className="flex flex-col gap-3">
            <div>
              <h2 id="remembered" tabIndex={-1} className="font-semibold outline-none">
                {t.memory.title}
              </h2>
              <p className="text-sm text-muted-foreground">{t.memory.hint}</p>
            </div>
            <Remembered />
          </div>
          {permissions.includes("demo.reset") && (
            <div>
              <ResetDemo />
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
