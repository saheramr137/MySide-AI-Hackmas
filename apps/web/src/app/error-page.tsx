import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { EntryFrame } from "./entry-frame";

/**
 * Stands in for a page that failed. The details stay in the browser's console, where React reports them. Both ways on
 * load the app again, because what failed can also be a file that did not arrive.
 */
export function ErrorPage() {
  const { t } = useI18n();
  const title = useRef<HTMLHeadingElement>(null);
  // Whatever had the focus is gone with the page.
  useEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <EntryFrame>
      <div className="flex w-full max-w-md flex-col gap-7">
        <title>{`${t.failure.page} | MySide AI`}</title>
        <div className="flex flex-col gap-3">
          <h1 ref={title} tabIndex={-1} className="heading-statement focus-ring rounded-sm">
            {t.failure.page}
          </h1>
          <p className="text-lg text-pretty text-muted-foreground">{t.failure.pageHelp}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => window.location.reload()}>{t.failure.retry}</Button>
          <Button asChild variant="outline">
            <Link to="/data" reloadDocument>
              {t.data.home.back}
            </Link>
          </Button>
        </div>
      </div>
    </EntryFrame>
  );
}
