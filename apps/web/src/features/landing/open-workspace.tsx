import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";

export interface VisitorDemo {
  isStarting: boolean;
  start: () => void;
}

/** Null until the server has said that anyone can try the app, which is asked after the page has appeared (`isReady`). */
export function useVisitorDemo(to: string, isReady = true): VisitorDemo | null {
  const navigate = useNavigate();
  const [isOffered, setIsOffered] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  useEffect(() => {
    if (!isReady) return;
    let isShown = true;
    void import("@/features/demo/start")
      .then(({ demoIsOffered }) => demoIsOffered())
      .then((offered) => {
        if (isShown) setIsOffered(offered);
      });
    return () => {
      isShown = false;
    };
  }, [isReady]);
  if (!isOffered) return null;
  return {
    isStarting,
    start: () => {
      setIsStarting(true);
      void import("@/features/demo/start")
        .then(({ startDemo }) => startDemo())
        // The next page offers it again, and explains why it did not work.
        .catch(() => undefined)
        .then(() => navigate(to, { viewTransition: true }));
    },
  };
}

export function OpenWorkspace({ demo, to }: { demo: VisitorDemo | null; to: string }) {
  const { t } = useI18n();
  const arrow = <ArrowRight aria-hidden className="rtl:-scale-x-100" />;
  if (demo) {
    return (
      <Button size="large" disabled={demo.isStarting} onClick={demo.start}>
        {demo.isStarting ? t.demo.starting : t.demo.start}
        {arrow}
      </Button>
    );
  }
  return (
    <Button asChild size="large">
      <Link to={to} viewTransition>
        {t.landing.open}
        {arrow}
      </Link>
    </Button>
  );
}
