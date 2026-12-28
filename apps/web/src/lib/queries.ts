import {
  AgentStatusSchema,
  MemoriesResponseSchema,
  MeResponseSchema,
  OrdersResponseSchema,
  PreferencesResponseSchema,
  SignInOptionsSchema,
  TasksResponseSchema,
  ViewResponseSchema,
  type MeResponse,
  type PreferencesResponse,
  type WorkspaceId,
} from "@myside/contracts";
import { MutationCache, QueryCache, QueryClient, queryOptions } from "@tanstack/react-query";
import { apiRequest, hasCode } from "./api-client";
import { demoIsOver } from "./demo";

/** Shared records change while people work, so what is on screen is read again this often. */
const SYNC_MS = 4000;

declare global {
  interface Window {
    /** The first request for the session, sent by index.html before any script has loaded. */
    earlySession?: Promise<Response> | undefined;
  }
}

function takeEarlySession(): Promise<Response> | undefined {
  const { earlySession } = window;
  // Only once: later the answer may have changed.
  window.earlySession = undefined;
  return earlySession;
}

/** Null when nobody is signed in. */
export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async ({ signal }): Promise<MeResponse | null> => {
    try {
      return await apiRequest("/api/me", MeResponseSchema, { signal }, takeEarlySession());
    } catch (error) {
      if (!hasCode(error, "UNAUTHENTICATED")) throw error;
      demoIsOver();
      return null;
    }
  },
  staleTime: Infinity,
});

export const signInOptionsQuery = queryOptions({
  queryKey: ["sign-in-options"],
  queryFn: ({ signal }) => apiRequest("/api/session/options", SignInOptionsSchema, { signal }),
});

/** The person's confirmed preferences. Null while the server has nowhere to keep them. */
export const preferencesQuery = queryOptions({
  queryKey: ["preferences"],
  queryFn: async ({ signal }): Promise<PreferencesResponse | null> => {
    try {
      return await apiRequest("/api/preferences", PreferencesResponseSchema, { signal });
    } catch (error) {
      if (hasCode(error, "NOT_FOUND")) return null;
      throw error;
    }
  },
  staleTime: Infinity,
});

/** What the server has: a model, and a service that understands speech. */
export const agentStatusQuery = queryOptions({
  queryKey: ["agent-status"],
  queryFn: ({ signal }) => apiRequest("/api/agent/status", AgentStatusSchema, { signal }),
  staleTime: Infinity,
});

/** What the person has asked MySide to remember. */
export const memoriesQuery = queryOptions({
  queryKey: ["memories"],
  queryFn: ({ signal }) => apiRequest("/api/memory", MemoriesResponseSchema, { signal }),
});

export const ordersQuery = queryOptions({
  queryKey: ["orders"],
  queryFn: ({ signal }) => apiRequest("/api/orders", OrdersResponseSchema, { signal }),
  refetchInterval: SYNC_MS,
});

export const tasksQuery = queryOptions({
  queryKey: ["tasks"],
  queryFn: ({ signal }) => apiRequest("/api/tasks", TasksResponseSchema, { signal }),
  refetchInterval: SYNC_MS,
});

export const viewQuery = (workspace: WorkspaceId) =>
  queryOptions({
    queryKey: ["view", workspace],
    queryFn: ({ signal }) =>
      apiRequest(`/api/view?workspace=${workspace}`, ViewResponseSchema, { signal }),
    refetchInterval: SYNC_MS,
  });

export function createQueryClient(): QueryClient {
  // Whichever request notices that the session has ended, the app returns to sign-in.
  const onError = (error: unknown) => {
    if (!hasCode(error, "UNAUTHENTICATED")) return;
    demoIsOver();
    client.setQueryData(meQuery.queryKey, null);
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: { queries: { retry: 1 } },
  });
  return client;
}
