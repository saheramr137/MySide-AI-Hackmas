import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { createApp } from "../../src/app.js";
import { openDatabase } from "../../src/infrastructure/database.js";
import type { FileStore } from "../../src/modules/files/file-store.js";
import type { Identity } from "../../src/modules/session/identity-provider.js";
import { sqlitePreferences } from "../../src/modules/preferences/preferences.store.js";
import { fakeIdentity, realBaker, realOwner } from "../fake-identity.js";

interface Options {
  files: FileStore;
  ownerPort: number;
  bakerPort: number;
}

/** The real app for an owner and for a baker, on the same new records in memory. Only the sign-in is a stand-in. */
export async function startBoxDemo({ files, ownerPort, bakerPort }: Options) {
  const db = openDatabase(":memory:");
  const listen = async (person: Identity, port: number): Promise<Server> => {
    const app = createApp({
      ...{ db, demoSignIn: false, identity: fakeIdentity(person), files },
      // Not our organization, so that these orders can never be taken for real ones.
      tenantId: "org_box_demo",
      preferences: sqlitePreferences(db),
      webDistDir: join(import.meta.dirname, "../../../web/dist"),
    });
    return new Promise((resolve, reject) => {
      const server = app.listen(port, "127.0.0.1", (error) => {
        if (error) reject(error);
        else resolve(server);
      });
    });
  };
  const owner = await listen(realOwner, ownerPort);
  const baker = await listen(realBaker, bakerPort);
  const portOf = (server: Server) => (server.address() as AddressInfo).port;
  return {
    ...{ ownerPort: portOf(owner), bakerPort: portOf(baker) },
    stop: async () => {
      for (const server of [owner, baker]) {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
      }
      db.close();
    },
  };
}
