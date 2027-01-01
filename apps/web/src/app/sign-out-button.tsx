import { cn } from "cn";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMe, useSignOut } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";

/** At the end of the account. The end of a demonstration is said in words, because it deletes everything in it. */
export function SignOutButton({ isSmall }: { isSmall: boolean }) {
  const { t } = useI18n();
  const { user, demo } = useMe();
  const signOut = useSignOut();
  const label = demo ? t.demo.end : t.session.signOut(user.name);
  const isNamed = Boolean(demo) && !isSmall;
  return (
    <Button
      variant="ghost"
      size={isNamed ? "default" : "icon"}
      // Its words need the whole width of the sidebar.
      className={cn("rounded-md", isNamed ? "w-full justify-start px-2.5" : !isSmall && "ms-auto")}
      aria-label={label}
      title={isNamed ? undefined : label}
      disabled={signOut.isPending}
      onClick={() => signOut.mutate()}
    >
      <LogOut aria-hidden className="rtl:-scale-x-100" />
      {isNamed && label}
    </Button>
  );
}
