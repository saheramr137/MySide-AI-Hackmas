import { useEffect, useRef } from "react";

const BARS = 24;

/** A scrolling history of loudness, so a person can see that they are being heard. */
export function MicLevel({ stream }: { stream: MediaStream }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof AudioContext === "undefined") return;
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const history = Array.from({ length: BARS }, () => 0);

    // Written straight to the DOM: rendering React ten times a second would only add work.
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const loudness = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
      history.push(Math.min(1, loudness * 5));
      history.shift();
      Array.from(container.current?.children ?? []).forEach((bar, index) => {
        (bar as HTMLElement).style.height = `${8 + (history[index] ?? 0) * 92}%`;
      });
    }, 100);

    return () => {
      clearInterval(timer);
      void audio.close();
    };
  }, [stream]);

  return (
    <div ref={container} aria-hidden className="flex h-10 flex-1 items-center gap-1">
      {Array.from({ length: BARS }, (_, index) => (
        <span
          key={index}
          className="h-[8%] flex-1 rounded-full bg-linear-to-t from-light-violet to-light-pink"
        />
      ))}
    </div>
  );
}
