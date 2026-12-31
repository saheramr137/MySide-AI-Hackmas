import "@/features/landing/landing.css";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useState } from "react";
import { useLocation } from "react-router";
import { Opening } from "@/features/landing/opening";
import { useVisitorDemo } from "@/features/landing/open-workspace";
import { SiteHeader } from "@/features/landing/site-header";
import { useWords } from "@/features/landing/words";
import { useTheme } from "@/hooks/use-theme";
import type { Role } from "@/i18n/landing";

/** How long the rest of the page waits for the first picture at most. */
const PATIENCE = 3000;

/** Where each visit to this page was left, so that going back leads there again. */
const places = new Map<string, number>();

interface Found {
  file?: typeof import("./landing-chapters");
  error?: Error;
}

/**
 * The chapters and the footer are a file of their own, so that the first words and the first picture don't wait for them.
 * They are asked for when that picture is there.
 */
function useChapters(isReady: boolean) {
  const [{ file, error }, setFound] = useState<Found>({});
  const isWhole = useDeferredValue(!!file);
  useEffect(() => {
    if (!isReady) return;
    import("./landing-chapters").then(
      (file) => setFound({ file }),
      (error: Error) => setFound({ error }),
    );
  }, [isReady]);

  const { key } = useLocation();
  const [place] = useState(() => places.get(key));
  useLayoutEffect(() => () => void places.set(key, window.scrollY), [key]);
  useLayoutEffect(() => {
    if (place !== undefined) {
      window.scrollTo({ top: place, behavior: "instant" });
      return;
    }
    // The address, or a link that was pressed before the chapters were there, may name one of them.
    if (!isWhole || !location.hash) return;
    // Somebody who has already scrolled on stays where they are.
    if (window.scrollY >= window.innerHeight) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
  }, [isWhole, place]);
  if (error) throw error;
  return { chapters: file, isWhole };
}

export function LandingPage() {
  const words = useWords();
  const theme = useTheme();
  // Once the first picture is there, or has taken too long.
  const [isReady, setIsReady] = useState(false);
  const goOn = useCallback(() => setIsReady(true), []);
  useEffect(() => {
    const late = setTimeout(goOn, PATIENCE);
    return () => clearTimeout(late);
  }, [goOn]);
  const demo = useVisitorDemo("/data", isReady);
  const { chapters, isWhole } = useChapters(isReady);
  // Shared, because a shadow in the opening leads to the same person further down.
  const [role, setRole] = useState<Role>("accountant");

  return (
    <div className="landing">
      <title>{`MySide AI | ${words.title}`}</title>
      <SiteHeader demo={demo} theme={theme} isWhole={isWhole} />
      <main>
        <Opening demo={demo} onChoose={setRole} onPicture={goOn} />
        {chapters ? (
          <chapters.Chapters demo={demo} role={role} onChoose={setRole} isWhole={isWhole} />
        ) : (
          <div className="landing-ahead" />
        )}
      </main>
      {chapters && isWhole && <chapters.SiteFooter demo={demo} theme={theme} />}
    </div>
  );
}
