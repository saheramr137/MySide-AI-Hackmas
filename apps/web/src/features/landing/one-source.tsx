import { cn } from "cn";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/i18n/i18n";
import { easeInOut, clamp01, prefersStill } from "@/lib/motion";
import { CHAPTERS, homeOf, PIECES, spotOf, traySlot, type Chapter } from "./arrangements";

const TRAVEL_MS = 950;
const STAGGER_MS = 24;

/**
 * The page's central story. The words scroll as on any page, and the picture beside them follows the
 * chapter in the middle of the screen: the same fourteen records become a list, one person's cards and
 * another's trays, each still tied by a thread to its place in the one source.
 */
export function OneSource() {
  const { t } = useI18n();
  const [chapter, setChapter] = useState<Chapter>("source");
  const chapters = useRef<HTMLOListElement>(null);

  useEffect(() => {
    // A line across the part of the screen where the words are: below the picture on a small one. The
    // chapter that touches it is the one being read.
    const line = window.matchMedia("(min-width: 64rem)").matches ? 55 : 72;
    const reading = new IntersectionObserver(
      (entries) => {
        const entry = entries.find(({ isIntersecting }) => isIntersecting);
        const next = CHAPTERS.find(
          (name) => name === (entry?.target as HTMLElement | undefined)?.dataset.chapter,
        );
        if (next) setChapter(next);
      },
      { rootMargin: `-${line}% 0px -${100 - line}% 0px` },
    );
    for (const item of chapters.current?.children ?? []) reading.observe(item);
    return () => reading.disconnect();
  }, []);

  return (
    <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div className="sticky top-0 z-10 max-lg:-mx-5 max-lg:bg-background max-lg:px-5 max-lg:py-4 sm:max-lg:-mx-8 sm:max-lg:px-8 lg:order-last lg:flex lg:h-svh lg:flex-col lg:justify-center">
        <div className="mx-auto flex w-full max-w-md flex-col gap-3 lg:max-w-[min(100%,82svh)]">
          <div className="source-stage">
            <SourceDrawing chapter={chapter} />
          </div>
          <p className="flex items-center gap-3 text-sm text-muted-foreground">
            <Badge>{t.landing.example}</Badge>
            <span className="max-lg:sr-only">{t.landing.source.caption}</span>
          </p>
        </div>
      </div>
      <ol ref={chapters}>
        {CHAPTERS.map((name) => {
          const { title, text, request } = t.landing.source.chapters[name];
          return (
            <li
              key={name}
              data-chapter={name}
              className="flex min-h-[62svh] flex-col justify-center gap-4 lg:min-h-[92svh]"
            >
              {request && (
                <p className="self-start rounded-lg rounded-es-sm bg-muted px-4 py-2.5">
                  {request}
                </p>
              )}
              <h3
                className={cn(
                  "text-2xl font-semibold transition-colors duration-500 ltr:tracking-tight",
                  name !== chapter && "text-muted-foreground",
                )}
              >
                {title}
              </h3>
              <p className="max-w-md text-lg text-muted-foreground">{text}</p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function SourceDrawing({ chapter }: { chapter: Chapter }) {
  const { t, locale, formatNumber, formatClockTime } = useI18n();
  const isMirrored = locale === "ar";
  const pieces = useRef<(SVGGElement | null)[]>([]);
  const threads = useRef<(SVGPathElement | null)[]>([]);
  const spots = useRef(PIECES.map(({ id }) => spotOf("source", id)));

  /** Mirrors a position for right-to-left reading. `width` is that of a shape measured from its start. */
  const across = (x: number, width = 0) => (isMirrored ? 100 - x - width : x);

  // Written straight to the drawing: a journey is sixty frames, and nothing else depends on them.
  useLayoutEffect(() => {
    const place = (id: number) => {
      const spot = spots.current[id];
      if (!spot) return;
      const flip = (x: number) => (isMirrored ? 100 - x : x);
      const home = homeOf(id);
      const [x, homeX, foot] = [flip(spot.x), flip(home.x), spot.y + spot.r];
      pieces.current[id]?.setAttribute(
        "transform",
        `translate(${x.toFixed(2)} ${spot.y.toFixed(2)}) scale(${spot.r.toFixed(3)})`,
      );
      threads.current[id]?.setAttribute(
        "d",
        foot < home.y - 3
          ? `M${homeX} ${home.y}C${homeX} ${home.y - 13} ${x} ${foot + 15} ${x} ${foot}`
          : "",
      );
    };

    const from = spots.current;
    const to = PIECES.map(({ id }) => spotOf(chapter, id));
    if (prefersStill()) {
      spots.current = to;
      for (const { id } of PIECES) place(id);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const elapsed = now - start;
      spots.current = PIECES.map(({ id }) => {
        const [a, b] = [from[id] ?? homeOf(id), to[id] ?? homeOf(id)];
        const travelled = clamp01((elapsed - id * STAGGER_MS) / TRAVEL_MS);
        const k = easeInOut(travelled);
        const isMoving = a.x !== b.x || a.y !== b.y;
        return {
          x: a.x + (b.x - a.x) * k,
          y: a.y + (b.y - a.y) * k - (isMoving ? Math.sin(travelled * Math.PI) * 5 : 0),
          r: a.r + (b.r - a.r) * k,
        };
      });
      for (const { id } of PIECES) place(id);
      if (elapsed < TRAVEL_MS + PIECES.length * STAGGER_MS) frame = requestAnimationFrame(step);
    };
    step(start);
    return () => cancelAnimationFrame(frame);
  }, [chapter, isMirrored]);

  const orders = [
    { name: "Sarah", time: formatClockTime("16:55"), count: 4 },
    { name: "John", time: formatClockTime("17:00"), count: 10 },
  ];

  const list = (
    <>
      {[t.orders.record, t.orders.pickup].map((label, index) => (
        <Words key={label} x={across([6, 27][index] ?? 6)} y={17.5} quiet>
          {label}
        </Words>
      ))}
      {orders.map(({ name, time }, row) => (
        <g key={name}>
          <path d={`M1 ${22 + row * 22}H99`} className="stroke-border" strokeWidth={0.25} />
          <Words x={across(6)} y={33.3 + row * 22} strong>
            {name}
          </Words>
          <Words x={across(27)} y={33.3 + row * 22}>
            {time}
          </Words>
        </g>
      ))}
    </>
  );
  const cards = orders.map(({ name, time, count }, index) => {
    const [x, width] = index === 0 ? [5, 39] : [48, 47];
    return (
      <g key={name}>
        <Panel x={across(x, width)} y={14} width={width} height={49} />
        <Words x={across(x + 4)} y={22} strong>
          {time}
        </Words>
        <Words x={across(x + 4)} y={28}>
          {name}
        </Words>
        <Words x={across(x + width - 4)} y={22} quiet end>
          {formatNumber(count)}
        </Words>
      </g>
    );
  });
  const trays = [6, 6, 2].map((count, tray) => {
    const x = 5 + tray * 31;
    return (
      <g key={tray}>
        <Panel x={across(x, 28)} y={14} width={28} height={49} />
        <Words x={across(x + 3)} y={22} strong>
          {t.trays.name(formatNumber(tray + 1))}
        </Words>
        <Words x={across(x + 25)} y={22} quiet end>
          {formatNumber(count)}
        </Words>
      </g>
    );
  });
  const places = (name: Chapter, ids: number[]) =>
    ids.map((id) => {
      const { x, y, r } = name === "baker" ? traySlot(id) : spotOf(name, id);
      return (
        <circle
          key={id}
          cx={across(x)}
          cy={y}
          r={r}
          className="fill-transparent stroke-input"
          strokeWidth={0.3}
          strokeDasharray="1 0.8"
        />
      );
    });
  const everyone = PIECES.map(({ id }) => id);

  return (
    <svg
      aria-hidden
      data-showing={chapter}
      viewBox="0 0 100 92"
      className="w-full overflow-visible"
    >
      <Scene shown={chapter !== "kept"}>
        <rect
          x={1}
          y={1}
          width={98}
          height={66}
          rx={2.6}
          className="fill-card stroke-input"
          strokeWidth={0.25}
        />
        <path d="M1 10.5H99" className="stroke-border" strokeWidth={0.25} />
      </Scene>
      {(["source", "owner", "baker"] as const).map((name) => (
        <Scene key={name} shown={chapter === name}>
          <Words x={across(5)} y={7} strong>
            {t.landing.source.frames[name]}
          </Words>
          {name === "source" ? list : name === "owner" ? cards : trays}
          {name === "baker" && places("baker", [14, 15, 16, 17])}
        </Scene>
      ))}
      <Scene shown={chapter === "kept"}>
        {(["owner", "baker"] as const).map((name, index) => (
          <g
            key={name}
            transform={`translate(${across(index * 51.5 + 0.5, 47.5)} 24) scale(0.475)`}
          >
            <rect
              x={1}
              y={1}
              width={98}
              height={66}
              rx={4}
              className="fill-card stroke-input"
              strokeWidth={0.5}
            />
            <Words x={across(5)} y={9.4} strong large>
              {t.landing.source.frames[name]}
            </Words>
            {places(name, name === "baker" ? [...everyone, 14, 15, 16, 17] : everyone)}
          </g>
        ))}
      </Scene>

      <rect x={4} y={74.5} width={92} height={16} rx={2.6} className="source-plate" />
      <Words x={across(13)} y={88} quiet>
        {t.landing.worlds.shared}
      </Words>
      {PIECES.map(({ id, owner }) => (
        <path
          key={id}
          ref={(node) => void (threads.current[id] = node)}
          className={cn(
            "fill-transparent opacity-55",
            owner === "sarah" ? "stroke-unit-1" : "stroke-unit-2",
          )}
          strokeWidth={0.22}
        />
      ))}
      {PIECES.map(({ id }) => {
        const { x, y } = homeOf(id);
        return <circle key={id} cx={across(x)} cy={y} r={1.1} className="fill-primary" />;
      })}
      {PIECES.map(({ id, owner }) => (
        <g key={id} ref={(node) => void (pieces.current[id] = node)}>
          <circle r={1} className={owner === "sarah" ? "fill-unit-1" : "fill-unit-2"} />
          <text
            y={0.36}
            textAnchor="middle"
            fontSize={1}
            fontWeight={600}
            className="fill-unit-foreground"
          >
            {owner === "sarah" ? "S" : "J"}
          </text>
        </g>
      ))}
    </svg>
  );
}

function Scene({ shown, children }: { shown: boolean; children: ReactNode }) {
  return (
    <g
      className={cn(
        "transition-opacity duration-500 motion-reduce:transition-none",
        !shown && "opacity-0",
      )}
    >
      {children}
    </g>
  );
}

function Panel(props: { x: number; y: number; width: number; height: number }) {
  return <rect {...props} rx={2} className="fill-subtle stroke-border" strokeWidth={0.25} />;
}

interface WordsProps {
  x: number;
  y: number;
  strong?: boolean;
  quiet?: boolean;
  large?: boolean;
  /** The position is where the words end, not where they start. */
  end?: boolean;
  children: string;
}

function Words({ x, y, strong, quiet, large, end, children }: WordsProps) {
  return (
    <text
      x={x}
      y={y}
      fontSize={large ? 6.4 : 3.5}
      fontWeight={strong ? 600 : 400}
      textAnchor={end ? "end" : "start"}
      className={quiet ? "fill-muted-foreground" : "fill-foreground"}
    >
      {children}
    </text>
  );
}
