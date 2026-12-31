import { ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { useI18n } from "@/i18n/i18n";
import type { VisitorDemo } from "./open-workspace";
import { useWords } from "./words";

interface WorkspaceWayProps {
  demo: VisitorDemo | null;
  small?: boolean;
}

/** The way into the workspace: a live demonstration where the server offers one, and otherwise the page to sign in. */
export function WorkspaceWay({ demo, small = false }: WorkspaceWayProps) {
  const { t } = useI18n();
  const words = useWords();
  const className = small ? "go go-small" : "go";
  const point = (
    <span className="go-point">
      <ArrowRight aria-hidden className="rtl:-scale-x-100" />
    </span>
  );
  if (demo) {
    return (
      <button type="button" className={className} disabled={demo.isStarting} onClick={demo.start}>
        <span className="go-label">{demo.isStarting ? t.demo.starting : t.demo.start}</span>
        {point}
      </button>
    );
  }
  return (
    <Link to="/data" viewTransition className={className}>
      <span className="go-label">{words.open}</span>
      {point}
    </Link>
  );
}
