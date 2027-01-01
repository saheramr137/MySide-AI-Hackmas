import { cn } from "cn";
import { useEffect, useRef, type CSSProperties } from "react";
import { seriesColor } from "@/components/units";
import { useI18n } from "@/i18n/i18n";
import { CAPTIONS, placeOf, PIECES, recordPlace, WORLDS, type World } from "./arrangements";
import "./worlds.css";

const style = ({ x, y }: { x: number; y: number }, index = 0) =>
  ({ "--x": `${x}em`, "--y": `${y}em`, "--order": index }) as CSSProperties;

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

  const captions: Record<World, string[]> = {
    due: ["16:55", "17:00"].map(formatClockTime),
    batches: [1, 2, 3].map((batch) => t.batches.name(formatNumber(batch))),
    largest: ["John", "Sarah"],
  };

  return (
    <div aria-hidden className="worlds" data-moving={isMoving}>
      <div className="worlds-camera">
        <div className="worlds-glow" />
        <div ref={scene} className="worlds-scene">
          <div className="layer layer-shared">
            <span
              className="layer-text"
              style={{ insetInlineStart: "1.9em", insetBlockStart: "9.7em" }}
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
                {CAPTIONS[name].map(({ x, y }, index) => (
                  <span
                    key={index}
                    className="layer-text"
                    style={{ insetInlineStart: `${x}em`, insetBlockStart: `${y}em` }}
                  >
                    {captions[name][index]}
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
