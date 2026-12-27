import { cn } from "cn";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { seriesColor } from "@/components/units";
import { useI18n } from "@/i18n/i18n";
import { placeOf, PIECES, recordPlace, WORLDS, type World } from "./arrangements";
import "./worlds.css";

const SHOWN_FOR_MS = 4500;

const prefersStill = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true;

const style = ({ x, y }: { x: number; y: number }, index = 0) =>
  ({ "--x": `${x}em`, "--y": `${y}em`, "--order": index }) as CSSProperties;

export function useWorlds() {
  const [world, setWorld] = useState<World>("trays");
  const [isMoving, setMoving] = useState(() => !prefersStill());
  /** Once a person chooses, the choice stays. */
  const [isChosen, setChosen] = useState(false);
  const isCycling = isMoving && !isChosen;

  useEffect(() => {
    if (!isCycling) return;
    const timer = setInterval(() => {
      if (!document.hidden) setWorld(after);
    }, SHOWN_FOR_MS);
    return () => clearInterval(timer);
  }, [isCycling]);

  return {
    world,
    isMoving,
    choose: (next: World) => {
      setChosen(true);
      setWorld(next);
    },
    toggleMotion: () => {
      setMoving(!isMoving);
      setChosen(false);
    },
  };
}

const after = (world: World): World => WORLDS[(WORLDS.indexOf(world) + 1) % WORLDS.length] ?? world;

/**
 * One plate of shared records with three views floating above it. The view in use comes to the top, and
 * the same pieces travel to their places in it. Outlines mark where the other views would put them.
 */
export function WorldsScene({ world, isMoving }: { world: World; isMoving: boolean }) {
  const { t, formatClockTime, formatNumber } = useI18n();
  const scene = useRef<HTMLDivElement>(null);

  // A little parallax for a mouse, anywhere on the page's first screen.
  useEffect(() => {
    if (!isMoving) return;
    const lean = ({ pointerType, clientX, clientY }: PointerEvent) => {
      if (pointerType !== "mouse") return;
      scene.current?.style.setProperty("--tilt-x", String((clientX / innerWidth - 0.5) * 7));
      scene.current?.style.setProperty("--tilt-y", String((clientY / innerHeight - 0.5) * -6));
    };
    addEventListener("pointermove", lean, { passive: true });
    return () => removeEventListener("pointermove", lean);
  }, [isMoving]);

  const captions: Record<World, { text: string; x: number; y: number }[]> = {
    pickup: [
      { text: formatClockTime("16:55"), x: 1.6, y: 1.7 },
      { text: formatClockTime("17:00"), x: 13.1, y: 1.7 },
    ],
    trays: [1, 2, 3].map((tray) => ({
      text: t.trays.name(formatNumber(tray)),
      x: 1.9 + (tray - 1) * 8.4,
      y: 1.7,
    })),
    largest: [
      { text: "John", x: 1.6, y: 0.7 },
      { text: "Sarah", x: 1.6, y: 5.7 },
    ],
  };

  return (
    <div aria-hidden className="worlds" data-moving={isMoving}>
      <div className="worlds-camera">
        <div className="worlds-glow" />
        <div ref={scene} className="worlds-scene">
          <div className="layer layer-shared">
            <span
              className="layer-text"
              style={{ insetInlineStart: "1.9em", insetBlockStart: "9em" }}
            >
              {t.landing.worlds.shared}
            </span>
            {PIECES.map(({ id }) => (
              <span key={id} className="record" style={style(recordPlace(id))} />
            ))}
          </div>
          <div className="worlds-float">
            {WORLDS.map((name) => (
              <div
                key={name}
                className="layer layer-view"
                data-depth={(WORLDS.indexOf(name) - WORLDS.indexOf(world) + 3) % 3}
              >
                {PIECES.map(({ id }) => (
                  <span key={id} className="piece-place" style={style(placeOf(name, id))} />
                ))}
                {captions[name].map(({ text, x, y }) => (
                  <span
                    key={text}
                    className="layer-text"
                    style={{ insetInlineStart: `${x}em`, insetBlockStart: `${y}em` }}
                  >
                    {text}
                  </span>
                ))}
              </div>
            ))}
            {PIECES.map(({ id, owner }) => (
              <span
                key={id}
                className="piece"
                data-owner={owner}
                style={style(placeOf(world, id), id)}
              >
                {/* Keyed by world, so that each journey starts its own hop. */}
                <span
                  key={world}
                  className={cn("piece-body", seriesColor(owner === "sarah" ? 0 : 1))}
                >
                  <span>{owner === "sarah" ? "S" : "J"}</span>
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Chooses the view on top. The choices are the scene's explanation, so they are real text. */
export function WorldsControls({ worlds }: { worlds: ReturnType<typeof useWorlds> }) {
  const { t } = useI18n();
  const label = worlds.isMoving ? t.landing.worlds.pause : t.landing.worlds.play;
  const Icon = worlds.isMoving ? Pause : Play;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-stretch border-t">
        <div
          role="group"
          aria-label={t.landing.worlds.label}
          className="grid flex-1 sm:grid-cols-3"
        >
          {WORLDS.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === worlds.world}
              onClick={() => worlds.choose(name)}
              className="focus-ring group relative flex min-h-11 cursor-pointer flex-col py-3 pe-4 text-start text-muted-foreground transition-colors hover:text-foreground aria-pressed:text-foreground"
            >
              <span
                aria-hidden
                className="absolute inset-x-0 -top-px h-0.5 origin-left scale-x-0 bg-primary transition-transform duration-500 group-aria-pressed:scale-x-100 max-sm:hidden rtl:origin-right"
              />
              <span className="font-semibold">{t.landing.worlds.names[name]}</span>
              <span className="text-sm">{t.landing.worlds.whose[name]}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={label}
          title={label}
          onClick={worlds.toggleMotion}
          className="focus-ring mt-3 grid size-11 shrink-0 cursor-pointer place-items-center rounded-md border text-muted-foreground transition-colors hover:text-foreground"
        >
          <Icon aria-hidden className="size-4" />
        </button>
      </div>
      <p className="text-sm text-muted-foreground">{t.landing.worlds.caption}</p>
    </div>
  );
}
