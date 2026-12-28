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
    <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
      <Button asChild variant="outline">
        <Link to="/orders/import">
          <FileDown aria-hidden />
          {t.exchange.importLink}
        </Link>
      </Button>
      <Button asChild variant="outline">
        <Link to="/orders/report">
          <FileText aria-hidden />
          {t.exchange.reportLink}
        </Link>
      </Button>
    </div>
  );
}
