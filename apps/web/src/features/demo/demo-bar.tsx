import type { DemoRole } from "@myside/contracts";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { segment, segments } from "@/components/ui/segments";
import { useMe, useSwitchRole } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";

const ROLES: DemoRole[] = ["owner", "baker"];

/** Always in sight in a demonstration: that it is one, how long it lasts, and the way to the other person's side. */
export function DemoBar() {
  const { t, formatClockTime } = useI18n();
  const { demo, role } = useMe();
  const switchRole = useSwitchRole();
  if (!demo) return null;
  const other = role === "owner" ? "baker" : "owner";
  const end = new Date(demo.expiresAt);
  const endTime = [end.getHours(), end.getMinutes()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");

  return (
    <section aria-label={t.demo.label} className="@container border-b bg-subtle text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-(--gutter) py-2">
        <p className="min-w-0 flex-1 basis-72 text-pretty text-muted-foreground">
          <Badge tone="preview" className="me-2">
            {t.demo.badge}
          </Badge>
          {t.demo.about(formatClockTime(endTime))}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div role="group" aria-label={t.demo.seeAs} className={segments}>
            {ROLES.map((option) => (
              <button
                key={option}
                type="button"
                className={segment}
                aria-pressed={option === role}
                disabled={switchRole.isPending}
                onClick={() => {
                  if (option !== role) switchRole.mutate(option);
                }}
              >
                {t.session.roles[option]}
              </button>
            ))}
          </div>
          {/* On a phone two screens cannot be side by side, and the records should come first. */}
          <Button asChild variant="link" size="inline" className="max-sm:hidden">
            <a href={`/orders?demo=${other}`} target="_blank" title={t.demo.beside[other]}>
              <span className="@max-5xl:sr-only">{t.demo.beside[other]}</span>
              <ExternalLink aria-hidden className="rtl:-scale-x-100" />
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}
