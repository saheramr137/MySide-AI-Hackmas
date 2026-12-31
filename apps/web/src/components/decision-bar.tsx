import { cn } from "cn";
import type { ReactNode } from "react";
import { WorkingLight } from "@/components/working-light";

interface DecisionBarProps {
  /** What is true until somebody decides. */
  note?: string;
  /** The decision is being carried out. */
  isWorking?: boolean;
  /** What came of it, such as why it could not be done. In sight together with the buttons. */
  message?: ReactNode;
  className?: string;
  /** The buttons, the one that goes on first. */
  children: ReactNode;
}

/** Where a person decides something: on night, and in sight however long the page is. */
export function DecisionBar(props: DecisionBarProps) {
  const { note, isWorking = false, message, className, children } = props;
  return (
    <div className={cn("sticky bottom-(--bar) z-10 py-2", className)}>
      <div className="night dark flex flex-wrap items-center gap-2 overflow-clip rounded-xl p-2 sm:gap-x-3 sm:p-2.5 shadow-raised max-sm:*:flex-auto">
        {message}
        {children}
        {note && (
          <p className="min-w-0 flex-1 px-1 text-sm text-muted-foreground max-sm:hidden">{note}</p>
        )}
        {isWorking && <WorkingLight className="absolute inset-x-0 bottom-0 w-full!" />}
      </div>
    </div>
  );
}
