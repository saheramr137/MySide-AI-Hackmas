import { cn } from "cn";
import { ArrowLeft } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { WorkingLight } from "@/components/working-light";

interface PageTitleProps {
  ref?: Ref<HTMLHeadingElement> | undefined;
  children: ReactNode;
}

/** The one title of a page. It takes the focus when the control that was used is gone. */
export function PageTitle({ ref, children }: PageTitleProps) {
  return (
    <h1
      id="workspace-title"
      ref={ref}
      tabIndex={-1}
      className="heading-page focus-ring w-fit max-w-full rounded-sm wrap-anywhere"
    >
      {children}
    </h1>
  );
}

interface PageHeaderProps {
  title: ReactNode;
  titleRef?: Ref<HTMLHeadingElement>;
  /** Where the page is part of something larger. */
  back?: { to: string; label: string };
  /** What the page shows right now, or what it is for. */
  note?: ReactNode;
  /** What can be done with the page as a whole. */
  actions?: ReactNode;
  /** Something about the page is being worked out. The light goes along the lower edge. */
  isWorking?: boolean;
}

/** Stays in sight above the work, and as low as its words allow, so that the records get the room. */
export function PageHeader(props: PageHeaderProps) {
  const { title, titleRef, back, note, actions, isWorking = false } = props;
  const words = back ? "sm:col-start-2" : "sm:col-start-1";
  return (
    // On phones what can be done stands beside the title, and what the page shows has a line of its own.
    <div
      className={cn(
        "sticky top-0 z-20 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b bg-card px-(--gutter) py-3 sm:grid sm:gap-x-4 sm:gap-y-0 lg:min-h-17",
        back ? "sm:grid-cols-[auto_minmax(0,1fr)_auto]" : "sm:grid-cols-[minmax(0,1fr)_auto]",
      )}
    >
      {back && (
        <Button asChild variant="ghost" size="icon" className="-ms-2.5 -me-1.5 sm:row-span-2">
          <Link to={back.to} aria-label={back.label} title={back.label}>
            <ArrowLeft aria-hidden className="rtl:-scale-x-100" />
          </Link>
        </Button>
      )}
      <div
        className={cn("min-w-0 flex-1 basis-36 sm:row-start-1", words, !note && "sm:row-span-2")}
      >
        <PageTitle ref={titleRef}>{title}</PageTitle>
      </div>
      {note && (
        <div
          className={cn(
            "min-w-0 text-sm text-muted-foreground max-sm:order-last max-sm:basis-full sm:row-start-2",
            words,
          )}
        >
          {note}
        </div>
      )}
      {actions && (
        <div className="flex max-w-full flex-wrap items-center gap-2 sm:-col-end-1 sm:row-span-2 sm:row-start-1">
          {actions}
        </div>
      )}
      {isWorking && <WorkingLight className="absolute inset-x-0 -bottom-px w-full!" />}
    </div>
  );
}

/** What stands under the header, on the same edge. `reading` keeps lines short where there is mostly text. */
export function PageBody({
  reading = false,
  children,
}: {
  reading?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`px-(--gutter) py-6 lg:py-8 ${reading ? "max-w-4xl" : ""}`}>{children}</div>
  );
}
