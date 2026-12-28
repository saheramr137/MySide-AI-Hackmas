import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMe, useSignOut } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";

export function SignOutButton() {
  const { t } = useI18n();
  const { user, demo } = useMe();
  const signOut = useSignOut();
  const label = demo ? t.demo.end : t.session.signOut(user.name);
  return (
    <Button
      variant="ghost"
      size="icon"
      className="lg:h-auto lg:w-18 lg:flex-col lg:gap-1 lg:py-2 lg:text-xs"
      aria-label={label}
      title={label}
      disabled={signOut.isPending}
      onClick={() => signOut.mutate()}
    >
      <LogOut aria-hidden className="rtl:-scale-x-100" />
      {demo ? (
        <span className="max-w-full whitespace-normal max-lg:sr-only">{label}</span>
      ) : (
        <bdi className="max-w-full truncate max-lg:sr-only">{user.name}</bdi>
      )}
    </Button>
  );
}
