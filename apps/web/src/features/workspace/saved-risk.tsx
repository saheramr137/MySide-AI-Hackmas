import { canApply, type AssessedView } from "@myside/contracts";
import { ShieldCheck } from "lucide-react";
import { Coverage } from "@/components/coverage";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import type { PresentedView } from "@/adapters/assessed-view";
import { RiskNotice } from "./verdict";

interface SavedRiskProps {
  current: AssessedView;
  /** A version that the server has tested on the same records. */
  safer: PresentedView | null;
  isSaving: boolean;
  onUseSafer: () => void;
}

/** The view was fine when it was kept, and the records have changed since. It is said without being asked. */
export function SavedRisk({ current, safer, isSaving, onUseSafer }: SavedRiskProps) {
  const { t } = useI18n();
  if (canApply(current)) {
    return (
      <RiskNotice assessed={current} blocked={false} isInUse title={t.proposal.warningTitle} />
    );
  }
  const hidesUrgent = current.risks.some(({ kind }) => kind === "hides_urgent_orders");
  return (
    <div role="alert">
      <RiskNotice
        assessed={current}
        blocked
        isInUse
        title={hidesUrgent ? t.savedRisk.hidesUrgent : t.savedRisk.overCapacity}
      >
        {safer ? (
          <div className="mt-3 flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground">
            <p className="font-semibold">{t.savedRisk.saferTitle}</p>
            <p className="text-muted-foreground first-letter:uppercase">{safer.title}</p>
            {safer.simulation && <Coverage simulation={safer.simulation} />}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button disabled={isSaving} onClick={onUseSafer}>
                <ShieldCheck aria-hidden />
                {t.savedRisk.useSafer}
              </Button>
              <p className="min-w-0 flex-1 basis-48 text-muted-foreground">{t.savedRisk.note}</p>
            </div>
          </div>
        ) : (
          <p>{t.savedRisk.noSafer}</p>
        )}
      </RiskNotice>
    </div>
  );
}
