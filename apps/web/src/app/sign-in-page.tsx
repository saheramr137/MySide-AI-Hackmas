import type { DemoRole } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SignIn } from "@/features/session/sign-in";
import { SignInScene } from "@/features/session/sign-in-scene";
import { signInOptionsQuery } from "@/lib/queries";
import { EntryFrame } from "./entry-frame";

/** The picture answers the account being considered. A real account is considered by the one who signs in, so it says "You". */
export function SignInPage() {
  const [role, setRole] = useState<DemoRole>("owner");
  const hasAccounts = (useQuery(signInOptionsQuery).data?.demoUsers ?? []).length > 0;
  return (
    <EntryFrame aside={<SignInScene role={hasAccounts ? role : null} />}>
      <SignIn onConsider={setRole} />
    </EntryFrame>
  );
}
