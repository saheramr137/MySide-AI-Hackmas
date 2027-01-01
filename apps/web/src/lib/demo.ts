import { DemoRoleSchema, type DemoRole } from "@myside/contracts";

/**
 * Whether this tab shows a visitor's demonstration, and as whom. It belongs to the tab, so that the owner and the team operator can
 * be open side by side, and so that a tab with a real account never turns into a demonstration. The key is shared
 * with index.html, which also reads the role from an address such as /orders?demo=baker.
 */
const KEY = "myside-demo";

let hasEnded = false;

export function demoRole(): DemoRole | null {
  try {
    return DemoRoleSchema.safeParse(sessionStorage.getItem(KEY)).data ?? null;
  } catch {
    return null;
  }
}

export function enterDemo(role: DemoRole): void {
  hasEnded = false;
  sessionStorage.setItem(KEY, role);
}

export function leaveDemo(): void {
  sessionStorage.removeItem(KEY);
}

/** The server no longer knows it. The person is told, instead of only being asked to sign in. */
export function demoIsOver(): void {
  if (!demoRole()) return;
  leaveDemo();
  hasEnded = true;
}

export const demoHasEnded = () => hasEnded;
