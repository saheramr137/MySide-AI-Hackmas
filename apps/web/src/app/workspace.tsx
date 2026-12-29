import { QueryClientProvider } from "@tanstack/react-query";
import { Suspense, useState } from "react";
import { Navigate, Outlet } from "react-router";
import { useMe } from "@/features/session/session";
import { createQueryClient } from "@/lib/queries";
import { SessionGate } from "./session-gate";

/** Everything behind sign-in: the shared data and the person using it. */
export function Workspace() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <SessionGate>
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </SessionGate>
    </QueryClientProvider>
  );
}

/** Pages about the records that a team shares. Somebody without them is led to their own data. The server decides by itself. */
export function SharedRecords() {
  return useMe().permissions.includes("orders.read") ? <Outlet /> : <Navigate to="/data" replace />;
}
