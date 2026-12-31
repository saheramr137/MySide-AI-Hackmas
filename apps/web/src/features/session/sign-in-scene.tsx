import type { DemoRole } from "@myside/contracts";
import { cn } from "cn";
import { seriesColor } from "@/components/units";
import { CAPTIONS, PIECES, placeOf, type World } from "@/features/landing/arrangements";
import { useI18n } from "@/i18n/i18n";
import large from "./near-1260.webp";
import small from "./near-840.webp";
import "./sign-in-scene.css";

/** The view each account works with. */
const WORLD_OF = { owner: "pickup", baker: "trays" } as const;

interface SignInSceneProps {
  /** The demo account being considered. Without one, the light is on whoever is about to sign in. */
  role: DemoRole | null;
}

/**
 * Many people and the same ground, and the light on one of them: the picture that the public page opens with, a step closer.
 * While a demo account is considered, the shadow has its name, and the same records stand as that account sees them.
 */
export function SignInScene({ role }: SignInSceneProps) {
  const { t } = useI18n();
  return (
    <aside
      aria-label={t.landing.title}
      className="dark relative isolate col-start-1 row-start-1 flex h-[clamp(13rem,38svh,24rem)] min-w-0 flex-col overflow-clip bg-background text-foreground lg:sticky lg:top-2 lg:col-start-2 lg:m-2 lg:ms-0 lg:h-[calc(100dvh-1rem)] lg:min-h-150 lg:rounded-xl"
    >
      <div className="relative min-h-0 flex-1">
        <div className="near">
          <div className="near-picture">
            <img
              src={small}
              srcSet={`${small} 840w, ${large} 1260w`}
              sizes="(min-width: 64rem) 70vw, 115vw"
              width={1260}
              height={900}
              alt=""
              fetchPriority="high"
            />
            <span aria-hidden className="near-name">
              <span key={role}>{role ? t.session.roles[role] : t.session.you}</span>
            </span>
          </div>
        </div>
        {/* On phones the name and the controls stand on the picture. */}
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-background/85 to-transparent lg:hidden"
        />
        <span
          aria-hidden
          className="strips absolute inset-x-0 -bottom-px h-24 rotate-180 bg-background max-lg:hidden"
        />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6 px-8 pt-3 pb-8 max-lg:hidden xl:px-10 xl:pb-10">
        <p className="heading-statement">
          <span className="block">{t.landing.sameData}</span>
          <span className="block text-primary">{t.landing.differentWorlds}</span>
        </p>
        {role && <Arrangement world={WORLD_OF[role]} />}
      </div>
    </aside>
  );
}

/** Fourteen cookies of two customers, where the view of one account puts them. */
function Arrangement({ world }: { world: (typeof WORLD_OF)[DemoRole] }) {
  const { t, formatClockTime, formatNumber } = useI18n();
  const captions: Record<Exclude<World, "largest">, string[]> = {
    pickup: ["16:55", "17:00"].map(formatClockTime),
    trays: [1, 2, 3].map((tray) => t.trays.name(formatNumber(tray))),
  };
  return (
    <figure className="w-full max-w-91 animate-fade motion-reduce:animate-none">
      <div aria-hidden className="relative h-[9.5em] text-[clamp(0.75rem,0.9vw,0.875rem)]">
        {CAPTIONS[world].map(({ x }, index) => (
          <span
            key={`${world}-${String(index)}`}
            className="absolute top-0 animate-fade font-medium text-muted-foreground motion-reduce:animate-none"
            style={{ insetInlineStart: `${String(x - 1.5)}em` }}
          >
            {captions[world][index]}
          </span>
        ))}
        {PIECES.map(({ id, owner }) => {
          const { x, y } = placeOf(world, id);
          return (
            <span
              key={id}
              className={cn(
                "piece absolute grid size-[2em] place-items-center rounded-full font-semibold text-unit-foreground shadow-unit transition-[inset] duration-500 ease-settle motion-reduce:transition-none",
                seriesColor(owner === "sarah" ? 0 : 1),
              )}
              style={{
                insetInlineStart: `${String(x - 1.5)}em`,
                insetBlockStart: `${String(y - 2.6)}em`,
                transitionDelay: `${String(id * 14)}ms`,
              }}
            >
              <span className="text-[0.8em]">{owner === "sarah" ? "S" : "J"}</span>
            </span>
          );
        })}
      </div>
      <figcaption>
        <span className="block font-semibold">{t.landing.worlds.whose[world]}</span>
        <span className="block text-sm text-muted-foreground">{t.landing.worlds.caption}</span>
      </figcaption>
    </figure>
  );
}
