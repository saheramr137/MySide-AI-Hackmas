import { useEffect, useRef } from "react";
import { useAmbientFrames } from "@/hooks/use-ambient-frames";
import { clamp01 } from "@/lib/motion";
import { PIECES } from "./arrangements";

/** Points along each thread. Enough for a smooth curve at any width. */
const POINTS = 56;
/** The light is drawn tiny and enlarged by the browser, which softens it without a blur filter. */
const GLOW_WIDTH = 128;
/** A light with its halo, drawn once and then only copied. */
const SPARK_SIZE = 64;

/**
 * The environment behind the opening of the page: one thread of light for each shared record, and the
 * record itself travelling along it. The threads run loose behind the first screen and draw together
 * behind the single source. Decoration only, so it is hidden from screen readers and loads last.
 */
export default function LivingThreads({ isMoving }: { isMoving: boolean }) {
  const stage = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const lines = useRef<HTMLCanvasElement>(null);
  const palette = useRef<Palette | null>(null);
  const lean = useRef({ x: 0, y: 0, toX: 0, toY: 0 });

  useEffect(() => {
    if (!isMoving) return;
    const follow = ({ pointerType, clientX, clientY }: PointerEvent) => {
      if (pointerType !== "mouse") return;
      lean.current.toX = clientX / innerWidth - 0.5;
      lean.current.toY = clientY / innerHeight - 0.5;
    };
    addEventListener("pointermove", follow, { passive: true });
    return () => removeEventListener("pointermove", follow);
  }, [isMoving]);

  useAmbientFrames(stage, isMoving, (seconds) => {
    const box = stage.current;
    const sharp = lines.current?.getContext("2d");
    const soft = glow.current?.getContext("2d");
    if (!box || !sharp || !soft) return;
    const { clientWidth: width, clientHeight: height } = box;
    if (width === 0 || height === 0) return;

    const at = lean.current;
    at.x += (at.toX - at.x) * 0.04;
    at.y += (at.toY - at.y) * 0.04;
    const track = box.parentElement?.getBoundingClientRect();
    const gathered = track
      ? clamp01(-track.top / Math.max(1, Math.min(track.height - height, height * 1.4)))
      : 0;

    // The stage is dark in both themes, so its colors never change.
    const { light, sparks } = (palette.current ??= readPalette(box));

    const curve = (index: number, along: number) => {
      const place = index / (PIECES.length - 1) - 0.5;
      const phase = seconds * 0.16;
      const swell =
        Math.sin(along * 3.4 + phase + place * 0.9 + at.x * 0.6) * 0.17 +
        Math.sin(along * 6.1 - phase * 0.7 + place * 1.7) * 0.055;
      // Where the ribbon turns on its edge, its threads cross; where it lies flat, they open.
      const turn = Math.sin(along * 4.3 + phase * 0.8) * 0.19 + 0.1;
      const loose = 1 - gathered * 0.8;
      const away = (swell + place * turn) * loose + at.y * 0.03 * (1 + place);
      // On the first screen the ribbon bends back before it reaches the controls below the sculpture.
      const room = 0.24 + gathered;
      return 0.56 + gathered * 0.24 + room * Math.tanh(away / room);
    };

    // A phone has no room beside the words, so there the ribbon is only a faint glow behind them.
    const isBeside = width >= 1024;
    const presence = isBeside ? 1 - gathered * 0.55 : 0.45 * (1 - gathered);
    const ratio = Math.min(devicePixelRatio, width < 768 ? 1.25 : 1.5);
    fit(sharp.canvas, width * ratio, height * ratio);
    fit(soft.canvas, GLOW_WIDTH, (GLOW_WIDTH * height) / width);

    for (const [context, isGlow] of [
      [soft, true],
      [sharp, false],
    ] as const) {
      const { width: w, height: h } = context.canvas;
      context.clearRect(0, 0, w, h);
      context.globalCompositeOperation = "lighter";
      const along = context.createLinearGradient(0, 0, w, 0);
      // Quiet where the words are, bright on the far side.
      along.addColorStop(isBeside ? 0.12 : 0, "transparent");
      along.addColorStop(isBeside ? 0.55 : 0.32, light);
      along.addColorStop(0.8, light);
      along.addColorStop(1, "transparent");
      context.strokeStyle = along;
      for (const { id } of PIECES) {
        if (isGlow && id % 3 !== 0) continue;
        context.beginPath();
        for (let point = 0; point <= POINTS; point++) {
          const x = point / POINTS;
          context.lineTo(x * w, curve(id, x) * h);
        }
        context.lineWidth = isGlow ? h * 0.07 : ratio * 0.9;
        context.globalAlpha =
          presence *
          (isGlow ? 0.16 - gathered * 0.08 : 0.1 + 0.3 * Math.abs(Math.sin(id * 1.3 + 0.6)));
        context.stroke();
      }
    }

    if (!isBeside) return;
    for (const { id, owner } of PIECES) {
      const x = (seconds * (0.012 + (id % 4) * 0.003) + id * 0.381) % 1;
      const strength = clamp01((x - 0.46) * 8) * clamp01((1 - x) * 6);
      const size = (16 + (id % 3) * 7) * ratio;
      sharp.globalAlpha = strength * presence;
      sharp.drawImage(
        sparks[owner],
        x * sharp.canvas.width - size / 2,
        curve(id, x) * sharp.canvas.height - size / 2,
        size,
        size,
      );
    }
  });

  return (
    <div ref={stage} aria-hidden className="sticky top-0 h-svh overflow-clip rtl:-scale-x-100">
      <canvas ref={glow} className="absolute inset-0 size-full" />
      <canvas ref={lines} className="absolute inset-0 size-full" />
    </div>
  );
}

/** Resizing a canvas clears it and costs memory, so only when needed. */
function fit(canvas: HTMLCanvasElement, width: number, height: number) {
  const [w, h] = [Math.round(width), Math.max(1, Math.round(height))];
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}

interface Palette {
  light: string;
  sparks: Record<"sarah" | "john", HTMLCanvasElement>;
}

function readPalette(element: Element): Palette {
  const styles = getComputedStyle(element);
  const color = (token: string) => styles.getPropertyValue(token).trim();
  return {
    light: color("--primary"),
    sparks: { sarah: spark(color("--unit-1")), john: spark(color("--unit-2")) },
  };
}

function spark(color: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SPARK_SIZE;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  const middle = SPARK_SIZE / 2;
  const disc = (radius: number, alpha: number) => {
    context.globalAlpha = alpha;
    context.beginPath();
    context.arc(middle, middle, radius, 0, Math.PI * 2);
    context.fill();
  };
  const halo = context.createRadialGradient(middle, middle, 0, middle, middle, middle);
  halo.addColorStop(0, color);
  halo.addColorStop(1, "transparent");
  context.fillStyle = halo;
  disc(middle, 0.5);
  context.fillStyle = color;
  disc(middle * 0.24, 1);
  return canvas;
}
