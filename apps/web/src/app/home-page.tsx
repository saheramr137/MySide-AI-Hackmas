import { SystemStatus } from "@/features/system-status/system-status";

// Foundation placeholder. MS-D01-01 replaces it with the workspace shell.
export function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-6">
      <h1 className="text-3xl font-semibold tracking-tight">MySide AI</h1>
      <p className="text-muted-foreground">Same data. Different worlds.</p>
      <SystemStatus />
    </main>
  );
}
