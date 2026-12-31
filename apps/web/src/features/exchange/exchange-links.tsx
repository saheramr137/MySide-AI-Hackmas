import { FileDown, FileText } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useMe } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";

/** For an owner whose server is connected to a file service. Nobody else is led to what they cannot use. */
export function ExchangeLinks() {
  const { t } = useI18n();
  if (!useMe().permissions.includes("orders.exchange")) return null;
  return (
    <>
      <Button asChild variant="ghost" className="px-3">
        <Link to="/orders/import" title={t.exchange.importLink}>
          <FileDown aria-hidden />
          <span className="max-sm:sr-only">{t.exchange.importLink}</span>
        </Link>
      </Button>
      <Button asChild variant="ghost" className="px-3">
        <Link to="/orders/report" title={t.exchange.reportLink}>
          <FileText aria-hidden />
          <span className="max-sm:sr-only">{t.exchange.reportLink}</span>
        </Link>
      </Button>
    </>
  );
}
