import { canApply } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ShieldAlert } from "lucide-react";
import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { viewQuery } from "@/lib/queries";

/** The orders page warns by itself. Somebody who is on another page is told as well, because the work is urgent. */
export function OrdersAlert() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const { data } = useQuery(viewQuery("orders"));
  if (pathname === "/orders" || !data?.current || canApply(data.current)) return null;
  return (
    <div role="alert" className="px-(--gutter) pt-4 pb-1">
      <Notice tone="urgent" icon={ShieldAlert} title={t.savedRisk.elsewhere}>
        <Button asChild variant="link" size="inline" className="justify-start">
          <Link to="/orders">
            {t.savedRisk.open}
            <ArrowRight aria-hidden className="rtl:-scale-x-100" />
          </Link>
        </Button>
      </Notice>
    </div>
  );
}
