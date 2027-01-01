import { Again } from "@/features/landing/again";
import { Closing, SiteFooter } from "@/features/landing/closing";
import { How } from "@/features/landing/how";
import { Light } from "@/features/landing/light";
import type { VisitorDemo } from "@/features/landing/open-workspace";
import { Pilot } from "@/features/landing/pilot";
import { Portrait } from "@/features/landing/portrait";
import { Roles } from "@/features/landing/roles";
import { Truth } from "@/features/landing/truth";
import type { Role } from "@/i18n/landing";

interface ChaptersProps {
  demo: VisitorDemo | null;
  role: Role;
  onChoose: (role: Role) => void;
  /** The first three come at once and the others just after them, so that a slow phone can answer in between. */
  isWhole: boolean;
}

/** What follows the opening. */
export function Chapters({ demo, role, onChoose, isWhole }: ChaptersProps) {
  return (
    <>
      <Again />
      <Roles role={role} onChoose={onChoose} />
      <How />
      {isWhole ? (
        <>
          <Portrait />
          <Truth />
          <Light />
          <Pilot demo={demo} />
          <Closing demo={demo} />
        </>
      ) : (
        <div className="landing-ahead" />
      )}
    </>
  );
}

export { SiteFooter };
