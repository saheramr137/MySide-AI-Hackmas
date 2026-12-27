import { CircleAlert, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useMe, useSignOut } from "@/features/session/session";
import { Choices } from "@/features/settings/choices";
import { OvenCapacity } from "@/features/settings/oven-capacity";
import { useLanguage } from "@/features/settings/use-preferences";
import { WorkspaceTitle } from "@/features/workspace/workspace-title";
import { useTheme } from "@/hooks/use-theme";
import { useI18n } from "@/i18n/i18n";
import { AppShell } from "./app-shell";

export function SettingsPage() {
  const { t } = useI18n();
  const { user, role } = useMe();
  const language = useLanguage();
  const { theme, toggle } = useTheme();
  const signOut = useSignOut();

  return (
    <AppShell title={t.settings.title} agent={null} agentSheet={null}>
      <div className="flex max-w-md flex-col gap-8">
        <div>
          <WorkspaceTitle>{t.settings.title}</WorkspaceTitle>
          <p className="mt-1 text-muted-foreground">{t.settings.intro}</p>
        </div>
        <div className="flex items-center justify-between gap-4">
          <p>
            <bdi className="font-semibold">{user.name}</bdi>
            <span className="block text-sm text-muted-foreground">{t.session.roles[role]}</span>
          </p>
          <Button variant="outline" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
            <LogOut aria-hidden className="rtl:-scale-x-100" />
            {t.settings.signOut}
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
        <OvenCapacity />
      </div>
    </AppShell>
  );
}
