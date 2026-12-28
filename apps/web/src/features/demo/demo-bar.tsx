import type { DemoRole } from "@myside/contracts";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMe, useSwitchRole } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";

const ROLES: DemoRole[] = ["owner", "baker"];
const OTHER = { owner: "baker", baker: "owner" } as const;

/** Always in sight in a demonstration: that it is one, how long it lasts, and the way to the other person's side. */
export function DemoBar() {
  const { t, formatClockTime } = useI18n();
  const { demo, role } = useMe();
  const switchRole = useSwitchRole();
  if (!demo) return null;
  const end = new Date(demo.expiresAt);
  const endTime = [end.getHours(), end.getMinutes()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");

  return (
    <section
      aria-label={t.demo.label}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b bg-subtle px-4 py-3 text-sm sm:px-6 lg:px-10"
    >
      <p className="min-w-0 flex-1 basis-72 text-pretty text-muted-foreground">
        <Badge className="me-2 bg-primary text-primary-foreground">{t.demo.badge}</Badge>
        {t.demo.about(formatClockTime(endTime))}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div
          role="group"
          aria-label={t.demo.seeAs}
          className="flex rounded-lg border bg-card p-0.5 text-card-foreground"
        >
          {ROLES.map((option) => (
            <Button
              key={option}
              variant={option === role ? "default" : "ghost"}
              aria-pressed={option === role}
              disabled={switchRole.isPending}
              onClick={() => {
                if (option !== role) switchRole.mutate(option);
              }}
            >
              {t.session.roles[option]}
            </Button>
          ))}
        </div>
        {/* On a phone two screens cannot be side by side, and the records should come first. */}
        <Button asChild variant="link" size="inline" className="whitespace-normal max-sm:hidden">
          <a href={`/orders?demo=${OTHER[role]}`} target="_blank">
            {t.demo.beside[OTHER[role]]}
            <ExternalLink aria-hidden className="rtl:-scale-x-100" />
          </a>
        </Button>
      </div>
    </section>
  );
}
