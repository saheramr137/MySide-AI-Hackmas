import type { DemoRole } from "@myside/contracts";
import { lazy, Suspense, useState } from "react";
import { WorldsScene } from "@/features/landing/worlds";
import { SignIn } from "@/features/session/sign-in";
import { useI18n } from "@/i18n/i18n";
import { EntryFrame } from "./entry-frame";

const LivingThreads = lazy(() => import("@/features/landing/living-threads"));

/** The view each account works with, as the scene arranges it. */
const WORLD_OF = { owner: "pickup", baker: "trays" } as const;

/** The scene answers the account being considered, and otherwise stays still beside the choice. */
export function SignInPage() {
  const { t } = useI18n();
  const [role, setRole] = useState<DemoRole>("owner");
  const world = WORLD_OF[role];

  return (
    <EntryFrame
      aside={
        <aside
          aria-label={t.landing.title}
          className="dark relative isolate m-2.5 me-0 hidden flex-col justify-between gap-6 overflow-clip lg:sticky lg:top-2.5 lg:h-[calc(100dvh-1.25rem)] rounded-xl border bg-background p-10 text-foreground lg:flex xl:p-12"
        >
          <div className="absolute inset-0 -z-10">
            <Suspense fallback={null}>
              <LivingThreads isMoving={false} />
            </Suspense>
          </div>
          <p className="text-display-sm font-semibold">
            <span className="block">{t.landing.sameData}</span>
            <span className="block text-primary">{t.landing.differentWorlds}</span>
          </p>
          {/* As wide as the height allows, so that the choice and the scene fit one screen. */}
          <div className="w-[min(100%,100dvh-21rem)] self-center">
            <WorldsScene world={world} isMoving={false} />
          </div>
          <div>
            <p className="font-semibold">{t.landing.worlds.whose[world]}</p>
            <p className="text-sm text-muted-foreground">{t.landing.worlds.caption}</p>
          </div>
        </aside>
      }
    >
      <SignIn onConsider={setRole} />
    </EntryFrame>
  );
}
