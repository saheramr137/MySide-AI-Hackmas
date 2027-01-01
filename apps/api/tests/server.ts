import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { MeResponse } from "@myside/contracts";
import { createApp, type AppOptions } from "../src/app.js";
import { openDatabase } from "../src/infrastructure/database.js";
import { startProviderSession } from "../src/modules/session/session.service.js";
import type { fakeIdentity } from "./fake-identity.js";

/** A real server with its own database, on a free port. */
export async function startServer(options: Partial<AppOptions> = {}) {
  const db = options.db ?? openDatabase(":memory:");
  const server: Server = createApp({ db, demoSignIn: true, ...options }).listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const send = async (cookie: string, method: string, path: string, body?: unknown) => {
    const response = await fetch(url + path, {
      method,
      headers: { cookie, ...(body !== undefined && { "content-type": "application/json" }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: text ? (JSON.parse(text) as unknown) : null,
    };
  };

  const withCookie = (cookie: string) => ({
    cookie,
    get: (path: string) => send(cookie, "GET", path),
    post: (path: string, body: unknown) => send(cookie, "POST", path, body),
    patch: (path: string, body: unknown) => send(cookie, "PATCH", path, body),
    put: (path: string, body: unknown) => send(cookie, "PUT", path, body),
    delete: (path: string) => send(cookie, "DELETE", path),
  });

  return {
    db,
    url,
    withCookie,
    anonymous: {
      get: (path: string) => send("", "GET", path),
      post: (path: string, body: unknown) => send("", "POST", path, body),
    },
    async signIn(role: MeResponse["role"]) {
      const { headers } = await send("", "POST", "/api/session", { userId: `user-${role}` });
      return withCookie(headers.get("set-cookie")?.split(";")[0] ?? "");
    },
    /**
     * Somebody who is not one of the two people of the demonstration, so the provider says who they are and which role they have.
     * The server must have been started with the same one. Their role changes with `people.sessions.set(id, …)`.
     */
    addPerson(people: ReturnType<typeof fakeIdentity>, id: string, role: MeResponse["role"]) {
      const person = { id, name: id, role };
      people.sessions.set(id, person);
      return withCookie(`myside_session=${startProviderSession(db, person, id)}`);
    },
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export type TestServer = Awaited<ReturnType<typeof startServer>>;
export type Client = Awaited<ReturnType<TestServer["signIn"]>>;
