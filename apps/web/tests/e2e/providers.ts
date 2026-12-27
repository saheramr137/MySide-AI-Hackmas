import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";

/**
 * Stands in for the network addresses of Gemini and Deepgram. The server, SDK, agent and rules are real; only what the model
 * "says" is scripted, so these tests show nothing about how well a model understands people.
 */
export async function startProviders() {
  const replies: { name: string; args: object }[] = [];
  const requests: string[] = [];
  /** What Deepgram "hears", and the recordings that it was sent. */
  const speech = { transcript: "", recordings: [] as Buffer[] };
  const server = createServer((req, res) => {
    void (async () => {
      const body = await buffer(req);
      if (req.url?.startsWith("/v1/listen")) {
        speech.recordings.push(body);
        const channels = [{ alternatives: [{ transcript: speech.transcript }] }];
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ results: { channels } }));
        return;
      }
      requests.push(body.toString());
      const functionCall = replies.shift();
      res.writeHead(functionCall ? 200 : 400, { "content-type": "application/json" });
      const parts = [{ functionCall }];
      res.end(
        JSON.stringify(
          functionCall
            ? { candidates: [{ content: { role: "model", parts } }] }
            : { error: { message: "The script has ended" } },
        ),
      );
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    speech,
    /** What the model does next: one call of one of the agent's tools. */
    will: (name: string, args: object) => void replies.push({ name, args }),
    stop: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

export type Providers = Awaited<ReturnType<typeof startProviders>>;
