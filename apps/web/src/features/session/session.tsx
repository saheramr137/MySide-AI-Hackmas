import {
  DEMO_ROLE_HEADER,
  MeResponseSchema,
  type DemoRole,
  type MeResponse,
} from "@myside/contracts";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createContext, use, type ReactNode } from "react";
import { z } from "zod";
import { startDemo } from "@/features/demo/start";
import { apiPost, apiRequest } from "@/lib/api-client";
import { enterDemo, leaveDemo } from "@/lib/demo";
import { meQuery } from "@/lib/queries";

const SessionContext = createContext<MeResponse | null>(null);

export function SessionProvider({ me, children }: { me: MeResponse; children: ReactNode }) {
  return <SessionContext value={me}>{children}</SessionContext>;
}

export function useMe(): MeResponse {
  const me = use(SessionContext);
  if (!me) throw new Error("useMe needs a SessionProvider");
  return me;
}

/** Nothing that was loaded for one person may be shown to the next. */
function switchPerson(queryClient: QueryClient, me: MeResponse | null) {
  // The session itself stays, because the page is watching it.
  queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== meQuery.queryKey[0] });
  queryClient.setQueryData(meQuery.queryKey, me);
}

export function useSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => apiPost("/api/session", { userId }, MeResponseSchema),
    onSuccess: (me) => {
      switchPerson(queryClient, me);
    },
  });
}

export function useStartDemo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: startDemo,
    onSuccess: (me) => {
      switchPerson(queryClient, me);
    },
  });
}

/** In a demonstration, the same visitor can be either person. */
export function useSwitchRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (role: DemoRole) =>
      apiRequest("/api/me", MeResponseSchema, { headers: { [DEMO_ROLE_HEADER]: role } }),
    // Only now, so that a switch that fails leaves the tab as the person whose screen it still shows.
    onSuccess: (me, role) => {
      enterDemo(role);
      switchPerson(queryClient, me);
    },
  });
}

/** Signing out of a demonstration deletes it. */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest("/api/session", z.undefined(), { method: "DELETE" }),
    onSuccess: () => {
      leaveDemo();
      switchPerson(queryClient, null);
    },
  });
}
