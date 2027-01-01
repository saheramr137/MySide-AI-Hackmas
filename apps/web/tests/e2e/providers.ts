import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";

/** Silence that a browser can really play: 16-bit sound at 24 kHz, as Gemini sends it. */
function silentWave(seconds: number): Buffer {
  const rate = 24_000;
  const size = Math.round(seconds * rate) * 2;
  const head = Buffer.alloc(44);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(36 + size, 4);
  head.write("WAVEfmt ", 8, "latin1");
  head.writeUInt32LE(16, 16);
  // One channel of plain samples.
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36, "latin1");
  head.writeUInt32LE(size, 40);
  return Buffer.concat([head, Buffer.alloc(size)]);
}

/** The same as MP3, as Deepgram sends it: frames of 417 bytes for 1,152 samples each, with nothing in them. */
function silentMp3(seconds: number): Buffer {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0xc4]);
  return Buffer.concat(Array.from({ length: Math.ceil((seconds * 44_100) / 1152) }, () => frame));
}

/**
 * Stands in for the network addresses of Gemini and Deepgram. The server, SDK, agent and rules are real; only what the model
 * "says" is scripted, so these tests show nothing about how well a model understands people.
 */
export async function startProviders() {
  const replies: { name: string; args: object }[] = [];
  const requests: string[] = [];
  /** What Deepgram "hears", and the recordings that it was sent. */
  const speech = {
    transcript: "",
    /** Words in it that it was not sure of. */
    unsure: [] as string[],
    recordings: [] as Buffer[],
    /** What it was told to listen for. */
    languages: [] as (string | null)[],
  };
  /** What the voices were given to read, and how long the silence is that they answer with. */
  const voices = { read: [] as { by: "deepgram" | "gemini"; text: string }[], seconds: 1 };
  const server = createServer((req, res) => {
    void (async () => {
      const body = await buffer(req);
      if (req.url?.startsWith("/v1/listen")) {
        speech.recordings.push(body);
        speech.languages.push(new URL(req.url, "http://x").searchParams.get("language"));
        const words = speech.transcript
          .split(" ")
          .map((word) => ({ word, confidence: speech.unsure.includes(word) ? 0.2 : 0.98 }));
        const channels = [{ alternatives: [{ transcript: speech.transcript, words }] }];
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ results: { channels } }));
        return;
      }
      if (req.url?.startsWith("/v1/speak")) {
        const { text } = JSON.parse(body.toString()) as { text: string };
        voices.read.push({ by: "deepgram", text });
        res.writeHead(200, { "content-type": "audio/mpeg" });
        res.end(silentMp3(voices.seconds));
        return;
      }
      if (req.url === "/v1beta/interactions") {
        const { input } = JSON.parse(body.toString()) as {
          input: { content: { text: string }[] }[];
        };
        voices.read.push({ by: "gemini", text: input[0]?.content[0]?.text ?? "" });
        const data = silentWave(voices.seconds).toString("base64");
        const content = [{ type: "audio", mime_type: "audio/wav", data }];
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ steps: [{ type: "model_output", content }] }));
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
    voices,
    /** What the model does next: one call of one of the agent's tools. */
    will: (name: string, args: object) => void replies.push({ name, args }),
    stop: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

export type Providers = Awaited<ReturnType<typeof startProviders>>;
