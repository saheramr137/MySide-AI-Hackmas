import { useI18n } from "@/i18n/i18n";

/** What the person said, on their side of the conversation. The orange point says whose words these are. */
export function Request({ children }: { children: string }) {
  const { t } = useI18n();
  return (
    <p className="relative ms-8 w-fit self-end rounded-2xl rounded-ee-md bg-accent px-4 py-2.5 wrap-anywhere">
      <span className="sr-only">{t.agent.asked} </span>
      <bdi>{children}</bdi>
      <span
        aria-hidden
        className="absolute -end-0.5 -bottom-0.5 size-2 rounded-full bg-you outline-3 outline-background"
      />
    </p>
  );
}
