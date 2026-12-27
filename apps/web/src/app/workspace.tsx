import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Outlet } from "react-router";
import { createQueryClient } from "@/lib/queries";
import { SessionGate } from "./session-gate";

/** Everything behind sign-in: the shared data and the person using it. */
export function Workspace() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <SessionGate>
        <Outlet />
      </SessionGate>
    </QueryClientProvider>
  );
}
