import type { AssessedView } from "@myside/contracts";
import { Eye, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { countedIn } from "@/adapters/assessed-view";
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

/** How many hidden orders are named, those due first. */
const MOST_NAMED = 6;

interface RiskNoticeProps {
  assessed: AssessedView;
  blocked: boolean;
  title: string;
  /** The view is in use, so what it hides is out of sight already. */
  isInUse?: boolean;
  /** What can be done about it. */
  children?: ReactNode;
}

export function RiskNotice(props: RiskNoticeProps) {
  const { blocked, title, isInUse = false, children } = props;
  const { simulation, risks } = props.assessed;
  const { t, formatNumber, formatClockTime } = useI18n();
  const overCapacity = risks.find((risk) => risk.kind === "exceeds_oven_capacity");
  const hidden = simulation.hidden.toSorted((a, b) => a.pickupTime.localeCompare(b.pickupTime));
  const unnamed = hidden.length - MOST_NAMED;
  return (
    <Notice tone="urgent" icon={blocked ? ShieldAlert : TriangleAlert} title={title}>
      {hidden.slice(0, MOST_NAMED).map((portion) => (
        <p key={portion.orderId}>
          {(isInUse ? t.savedRisk.outOfSight : t.proposal.outOfSight)(
            countedIn(simulation, t)(portion.quantity, formatNumber),
            portion.customer,
            formatClockTime(portion.pickupTime),
          )}
        </p>
      ))}
      {unnamed > 0 && <p>{t.orders.besides(t.exchange.orders(unnamed, formatNumber))}</p>}
      {overCapacity && (
        <p>{t.proposal.overCapacity(formatNumber(overCapacity.confirmedCapacity))}</p>
      )}
      {children}
    </Notice>
  );
}
