import { MeResponseSchema, SignInOptionsSchema, type MeResponse } from "@myside/contracts";
import { apiPost, apiRequest } from "@/lib/api-client";
import { enterDemo } from "@/lib/demo";

/** For the public page, which has none of the workspace's code. Not knowing means no. */
export const demoIsOffered = async (): Promise<boolean> =>
  apiRequest("/api/session/options", SignInOptionsSchema).then(
    ({ visitorDemo }) => visitorDemo,
    () => false,
  );

/** Opens a workspace for this visitor, or returns to the one they have, and shows it in this tab. */
export async function startDemo(): Promise<MeResponse> {
  const me = await apiPost("/api/demo/start", {}, MeResponseSchema);
  enterDemo("owner");
  return me;
}
