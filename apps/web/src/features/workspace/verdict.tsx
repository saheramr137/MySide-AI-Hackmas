import type { AssessedView } from "@myside/contracts";
import { Eye, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import type { StageOption } from "./use-review";

/** Why the selected view can or cannot be kept, in terms of the people it affects. */
export function Verdict({ option }: { option: StageOption }) {
  const { t } = useI18n();
  const { stage, shown, assessed, canKeep } = option;
  if (!assessed) return <Notice icon={Eye} title={t.proposal.nowTitle} />;
  if (assessed.risks.length > 0) {
    return (
      <RiskNotice
        assessed={assessed}
        blocked={!canKeep}
        title={canKeep ? t.proposal.warningTitle : t.proposal.blockedTitle}
      />
    );
  }
  if (shown.resolved.problem) return null;
  return (
    <Notice
      tone="safe"
      icon={ShieldCheck}
      title={stage === "alternative" ? t.proposal.saferTitle : t.proposal.safeTitle}
    >
      <p>{t.proposal.ordersUnchanged}</p>
    </Notice>
  );
}

interface RiskNoticeProps {
  assessed: AssessedView;
  blocked: boolean;
  title: string;
}

export function RiskNotice({ assessed: { simulation, risks }, blocked, title }: RiskNoticeProps) {
  const { t, formatNumber, formatClockTime } = useI18n();
  const oven = risks.find((risk) => risk.kind === "exceeds_oven_capacity");
  return (
    <Notice tone="urgent" icon={blocked ? ShieldAlert : TriangleAlert} title={title}>
      {simulation.hidden.map((portion) => (
        <p key={portion.orderId}>
          {t.proposal.outOfSight(
            t.units[simulation.unit](portion.quantity, formatNumber),
            portion.customer,
            formatClockTime(portion.pickupTime),
          )}
        </p>
      ))}
      {oven && <p>{t.proposal.ovenTooSmall(formatNumber(oven.confirmedCapacity))}</p>}
    </Notice>
  );
}
