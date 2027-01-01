import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";

export const ORDERS_FOLDER = "7001";
export const REPORTS_FOLDER = "7002";

interface FakeFile {
  name: string;
  folder: string;
  modifiedAt: string;
  versions: Buffer[];
}

/**
 * Stands in for Box, as its documentation describes it, behind a Sprites connector. The real connector follows the redirect of a
 * download itself and takes files at "/upload", as `followsRedirects` and `uploadUrl` do here: docs/api/progress.md
 */
export async function startFakeBox() {
  const files = new Map<string, FakeFile>();
  let nextId = 100;
  const state = {
    /** Answers every request this way instead. */
    failure: null as { status: number; retryAfter?: string } | null,
    /** Whether the gateway follows the redirect of a download itself. */
    followsRedirects: false,
    /** Where a download is redirected to, instead of here. */
    redirectTo: null as string | null,
    /** Sends other content than was described. */
    corrupts: false,
    /** Never answers. */
    hangs: false,
    /** What a connector does when it is not itself: a web page with status 200, or an answer that ends in the middle. */
    breaks: null as "page" | "cut" | null,
    /** Runs once, after the next file was described and before its content is sent. */
    beforeDownload: null as (() => void) | null,
    /** Accepts the next upload and loses the answer. */
    losesAnswer: false,
  };
  const requests: { method: string; path: string; headers: Record<string, unknown> }[] = [];

  const sha1 = (bytes: Buffer) => createHash("sha1").update(bytes).digest("hex");
  const versionOf = (id: string, index: number) => `${id}${String(index + 1).padStart(3, "0")}`;
  const latest = (file: FakeFile) => file.versions.at(-1) ?? Buffer.alloc(0);

  const server = createServer((req, res) => {
    void (async () => {
      const body = await buffer(req);
      const url = new URL(req.url ?? "/", "http://box.test");
      requests.push({ method: req.method ?? "", path: url.pathname, headers: req.headers });
      const json = (status: number, value: unknown, headers = {}) => {
        res.writeHead(status, { "content-type": "application/json", ...headers });
        res.end(JSON.stringify(value));
      };
      if (state.hangs) return;
      if (state.breaks === "page") {
        res.writeHead(200, { "content-type": "text/html" });
        res.end("<!doctype html><title>secret detail</title>");
        return;
      }
      if (state.breaks === "cut") {
        res.writeHead(200, { "content-type": "application/json", "content-length": "9999" });
        res.write('{"secret detail": ', () => req.socket.destroy());
        return;
      }
      if (state.failure) {
        const { status, retryAfter } = state.failure;
        json(status, { message: "secret detail" }, retryAfter && { "retry-after": retryAfter });
        return;
      }
      const [, area, ...path] = url.pathname.split("/");

      if (area === "download") {
        const file = files.get(path[0] ?? "");
        const content = file?.versions[Number(path[1])];
        if (!content) return json(404, {});
        res.writeHead(200, { "content-type": "application/octet-stream" });
        res.end(state.corrupts ? Buffer.from(content).fill("x") : content);
        return;
      }
      if (area === "upload" && path.join("/") === "files/content") {
        const text = body.toString();
        const { name, parent } = JSON.parse(
          /name="attributes"\r\n\r\n(.*)\r\n/.exec(text)?.[1] ?? "{}",
        ) as { name: string; parent: { id: string } };
        const start = body.indexOf("\r\n\r\n", body.indexOf('name="file"')) + 4;
        const content = body.subarray(start, body.lastIndexOf("\r\n--"));
        if (req.headers["content-md5"] !== sha1(content)) return json(412, {});
        const taken = [...files].find(([, f]) => f.name === name && f.folder === parent.id);
        if (taken) {
          const conflicts = { id: taken[0], sha1: sha1(latest(taken[1])) };
          return json(409, { code: "item_name_in_use", context_info: { conflicts } });
        }
        put(name, content, { folder: parent.id });
        if (state.losesAnswer) {
          state.losesAnswer = false;
          req.socket.destroy();
          return;
        }
        return json(201, { total_count: 1 });
      }
      if (area === "folders" && path[1] === "items") {
        const inside = [...files].filter(([, { folder }]) => folder === path[0]);
        const entries = inside.map(([id, file]) => ({
          ...{ type: "file", id, name: file.name, size: latest(file).length },
          modified_at: file.modifiedAt,
        }));
        const folder = { type: "folder", id: "9", name: "Old.csv", modified_at: null };
        return json(200, { total_count: entries.length + 1, entries: [folder, ...entries] });
      }
      const file = files.get(path[0] ?? "");
      if (area !== "files" || !file) return json(404, { code: "not_found" });
      const [id = ""] = path;
      if (path[1] === "content") {
        state.beforeDownload?.();
        state.beforeDownload = null;
        const wanted = url.searchParams.get("version");
        const index = file.versions.findIndex((_, one) => versionOf(id, one) === wanted);
        const location = state.redirectTo ?? `${base}/download/${id}/${index}`;
        if (state.followsRedirects) {
          res.writeHead(200).end(file.versions[index]);
          return;
        }
        res.writeHead(302, { location }).end();
        return;
      }
      const content = latest(file);
      json(200, {
        ...{ type: "file", id, name: file.name, size: content.length },
        parent: { type: "folder", id: file.folder },
        file_version: { id: versionOf(id, file.versions.length - 1), sha1: sha1(content) },
      });
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** Adds a file, or a version if the folder has one with that name. Returns its ID. */
  function put(name: string, content: string | Buffer, { folder = ORDERS_FOLDER } = {}): string {
    const bytes = Buffer.from(content);
    const known = [...files].find(([, file]) => file.name === name && file.folder === folder);
    if (known) {
      known[1].versions.push(bytes);
      return known[0];
    }
    const id = String(nextId++);
    // Written as Box does, with an offset.
    const modifiedAt = `2026-12-28T${String(10 + (nextId % 10)).padStart(2, "0")}:00:00-08:00`;
    files.set(id, { name, folder, modifiedAt, versions: [bytes] });
    return id;
  }

  return {
    baseUrl: base,
    uploadUrl: `${base}/upload`,
    state,
    files,
    requests,
    put,
    stop: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

export type FakeBox = Awaited<ReturnType<typeof startFakeBox>>;
