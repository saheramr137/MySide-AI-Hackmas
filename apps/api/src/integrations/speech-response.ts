import { SpeechError, type SpeechFailure } from "../modules/speech/speak.js";

/** What a refusal means. Nothing of the provider's own words is read, because they can repeat the text. */
export function failureOf(status: number): SpeechFailure {
  if (status === 401 || status === 403) return "authentication";
  if (status === 402) return "quota_exhausted";
  if (status === 429) return "rate_limited";
  if (status === 408 || status === 504) return "timed_out";
  return status >= 500 ? "unavailable" : "rejected";
}

/** Sends one request. A redirect could take the text and the key somewhere else, so it is a failure like any other. */
export async function askForSpeech(
  url: string,
  init: { headers: Record<string, string>; body: unknown; signal: AbortSignal },
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...init.headers },
      body: JSON.stringify(init.body),
      redirect: "error",
      signal: init.signal,
    });
  } catch {
    throw new SpeechError("unavailable");
  }
  if (response.ok) return response;
  await response.body?.cancel();
  throw new SpeechError(failureOf(response.status));
}
